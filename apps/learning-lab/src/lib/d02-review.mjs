import {createHash} from "node:crypto";
import {evaluate,REFERENCE,VERSION} from "./motor-d02.mjs";

// D02 candidate integration. The caller must authenticate the teacher and resolve
// goals/originals from private, verified storage, never from the request body.
export class D02Invalid extends Error {}
export class D02Conflict extends Error {}
const fail=(ok,msg)=>{if(!ok)throw new D02Invalid(msg);};
const conflict=(ok,msg)=>{if(!ok)throw new D02Conflict(msg);};
const obj=x=>x&&typeof x==="object"&&!Array.isArray(x);
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{5,200}$/.test(x);
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const whole=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const str=(x,max)=>{fail(typeof x==="string"&&x.trim().length>0&&x.trim().length<=max,"Campo de revisión inválido.");return x.trim();};
const ref=(x,nullable=false)=>{if(nullable&&x===null)return null;fail(id(x),"Referencia inválida.");return x;};
const choice=(x,allowed)=>{fail(allowed.includes(x),"Valor de revisión inválido.");return x;};
const number=(x,min,max)=>{fail(whole(x,min,max),"Valor numérico inválido.");return x;};
const bool=x=>{fail(typeof x==="boolean","Revisión explícita requerida.");return x;};
const digest=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const headOf=events=>digest(events.map(e=>e.id).sort());
const EMPTY=headOf([]);
export function normalizeD02(v){
 fail(obj(v)&&uuid(v.requestId)&&hex(v.expectedHead)&&id(v.goalId)&&v.confirm===true,"Solicitud D02 inválida o sin confirmación docente.");
 const core={kind:v.kind,requestId:v.requestId.toLowerCase(),expectedHead:v.expectedHead,goalId:v.goalId,confirm:true};
 if(v.kind==="rubric"){
  fail(Array.isArray(v.areas)&&v.areas.length>=1&&v.areas.length<=12,"La rúbrica requiere 1 a 12 criterios revisados.");
  const areas=v.areas.map(a=>{fail(obj(a)&&id(a.id),"Identificador de área inválido.");return{id:a.id,goalIndex:number(a.goalIndex,0,5),criterion:str(a.criterion,400),exercise:str(a.exercise,500),relevance:number(a.relevance,0,2),practiceUtility:number(a.practiceUtility,0,2)};});
  fail(new Set(areas.map(a=>a.id)).size===areas.length,"Áreas duplicadas.");
  return{...core,baseId:ref(v.baseId,true),areas};
 }
 if(v.kind==="observation"){
  fail(uuid(v.logicalId)&&v.listened===true,"Confirma escucha del original y revisión.");
  const startMs=number(v.startMs,0,86400000),endMs=number(v.endMs,1,86400000);
  fail(endMs>startMs,"Intervalo inválido.");
  return{...core,rubricId:ref(v.rubricId),logicalId:v.logicalId.toLowerCase(),baseId:ref(v.baseId,true),sourceId:ref(v.sourceId),areaId:ref(v.areaId),productionId:ref(v.productionId),order:number(v.order,0,1000000),startMs,endMs,taskClass:str(v.taskClass,150),context:str(v.context,250),modality:str(v.modality,80),comparisonKey:str(v.comparisonKey,150),language:str(v.language,60),help:choice(v.help,["none","documented","unknown"]),speaker:choice(v.speaker,["student","teacher","unknown"]),attribution:choice(v.attribution,["teacher-reviewed","unresolved"]),quality:choice(v.quality,["adequate","insufficient","unknown"]),coverage:choice(v.coverage,["complete","partial","unknown"]),opportunity:choice(v.opportunity,["eligible","not-eligible","unknown"]),outcome:choice(v.outcome,["success","difficulty","insufficient"]),independent:bool(v.independent),impact:number(v.impact,0,2),reason:str(v.reason,800),listened:true};
 }
 if(v.kind==="run")return{...core,rubricId:ref(v.rubricId)};
 throw new D02Invalid("Operación D02 no permitida.");
}
export function resolveD02(events,currentGoal,sources){
 fail(Array.isArray(events)&&Array.isArray(sources),"Expediente D02 inválido.");
 conflict(new Set(events.map(e=>e.id)).size===events.length&&new Set(events.map(e=>e.request.requestId)).size===events.length,"Registros D02 duplicados.");
 const chain=[],remaining=new Map(events.map(e=>[e.id,e]));let head=EMPTY;
 while(remaining.size){
  const next=[...remaining.values()].filter(e=>e.request.expectedHead===head);
  conflict(next.length===1,"Historial D02 bifurcado o incompleto; requiere reconciliación.");
  const e=next[0];
  fail(id(e.id)&&e.actor==="owner"&&obj(e.payload)&&JSON.stringify(normalizeD02(e.request))===JSON.stringify(e.request),"Registro D02 inválido.");
  remaining.delete(e.id);chain.push(e);head=headOf(chain);
 }
 const goals= currentGoal?{id:currentGoal.publication.id,version:currentGoal.version,targetLanguage:currentGoal.proposal.content.targetLanguage,supportLanguage:currentGoal.proposal.content.supportLanguage,objectives:currentGoal.proposal.content.objectives}:null;
 const scoped=chain.filter(e=>e.request.goalId===goals?.id);
 const rubrics=scoped.filter(e=>e.request.kind==="rubric");
 const currentRubric=rubrics.at(-1)||null;
 const histories=scoped.filter(e=>e.request.kind==="observation"&&e.request.rubricId===currentRubric?.id);
 const latest=new Map();for(const e of histories)latest.set(e.request.logicalId,e);
 const originals=sources.filter(s=>s.kind==="formal-original");
 fail(new Set(originals.map(s=>s.id)).size===originals.length,"Registro de originales ambiguo.");
 return{head,goal:goals,rubric:currentRubric,rubrics,observations:[...latest.values()].sort((a,b)=>a.id.localeCompare(b.id)),history:histories,runs:chain.filter(e=>e.request.kind==="run").map(e=>({id:e.id,request:e.request,createdAt:e.createdAt,payload:e.payload})),sources:originals};
}
export function prepareD02(request,state){
 const r=normalizeD02(request);
 conflict(r.expectedHead===state.head,"El expediente cambió. Actualiza y vuelve a revisar.");
 const g=state.goal;fail(g&&g.id===r.goalId,"Se requiere un objetivo publicado y acordado vigente.");
 if(r.kind==="rubric"){
  conflict(r.baseId===(state.rubric?.id??null),"La versión de rúbrica cambió.");
  fail(r.areas.every(a=>a.goalIndex<g.objectives.length),"El área no pertenece al objetivo aprobado.");
  return{version:state.rubrics.length+1,goalId:g.id,goalVersion:g.version,scale:"binary-reviewed-opportunity",areas:r.areas.map(a=>({...a,approvedCriterion:g.objectives[a.goalIndex].criterion}))};
 }
 const rb=state.rubric;fail(rb&&r.rubricId===rb.id,"Selecciona la rúbrica vigente.");
 if(r.kind==="observation"){
  const old=state.observations.find(e=>e.request.logicalId===r.logicalId);
  conflict(r.baseId===(old?.id??null),"La revisión de la observación cambió.");
  const s=state.sources.find(x=>x.id===r.sourceId);
  fail(s&&hex(s.sha256)&&whole(s.durationMs,1,86400000)&&r.endMs<=s.durationMs,"El intervalo no pertenece a un original histórico verificado.");
  fail(rb.payload.areas.some(a=>a.id===r.areaId),"Área ajena a la rúbrica.");
  fail([g.targetLanguage,g.supportLanguage,"unknown"].filter(Boolean).includes(r.language),"Idioma no identificado en el objetivo.");
  if(r.outcome!=="insufficient")fail(r.attribution==="teacher-reviewed"&&r.speaker==="student"&&r.quality==="adequate"&&r.coverage==="complete"&&r.opportunity==="eligible"&&r.language===g.targetLanguage&&r.independent&&r.help!=="unknown","No se puede puntuar evidencia no elegible o insuficiente.");
  return{order:r.order,productionId:r.productionId,sessionId:s.sessionId,sourceId:s.id,sourceSha256:s.sha256,startMs:r.startMs,endMs:r.endMs,areaId:r.areaId,goalId:g.id,goalVersion:g.version,rubricId:rb.id,rubricVersion:rb.payload.version,taskClass:r.taskClass,context:r.context,modality:r.modality,comparisonKey:r.comparisonKey,language:r.language,help:r.help,phase:"base",speaker:r.speaker,attribution:r.attribution,quality:r.quality,coverage:r.coverage,opportunity:r.opportunity,outcome:r.outcome,independent:r.independent,impact:r.impact,reason:r.reason,reviewedBy:"owner"};
 }
 fail(r.kind==="run","Operación inválida.");
 const observations=state.observations.map(e=>({id:e.id,...e.payload}));
 fail(observations.length<=100,"El alcance supera las 100 observaciones; requiere partición explícita, no cálculo parcial.");
 for(const o of observations){const s=state.sources.find(x=>x.id===o.sourceId);fail(s&&s.sha256===o.sourceSha256&&s.sessionId===o.sessionId&&o.endMs<=s.durationMs,"La fuente de una observación ya no está acreditada.");}
 const input={goal:{id:g.id,version:g.version,approved:true,targetLanguage:g.targetLanguage},rubric:{id:rb.id,version:rb.payload.version,goalId:g.id,goalVersion:g.version,scale:rb.payload.scale,areas:rb.payload.areas},sources:state.sources.map(s=>({id:s.id,sessionId:s.sessionId,kind:s.kind,sha256:s.sha256,durationMs:s.durationMs})).sort((a,b)=>a.id.localeCompare(b.id)),observations,interventions:[],cut:Math.max(0,...observations.map(o=>o.order)),parameters:{...REFERENCE}};
 const result=evaluate(input);
 return{status:"candidate-teacher-review-required",engine:VERSION,input,inputSha256:digest(input),result,resultSha256:digest(result),limitations:["Historical originals only; no verified practice duration adapter.","No intervention records yet; no transfer or retention claim.","Reviewed opportunities do not establish sufficient coverage for a complete learning plan.","Never visible to the student or automatically published."]};
}
export function replayD02(payload){
 fail(payload?.engine===VERSION&&payload.status==="candidate-teacher-review-required"&&digest(payload.input)===payload.inputSha256,"La entrada de la corrida no coincide.");
 const result=evaluate(payload.input);
 fail(digest(result)===payload.resultSha256&&digest(payload.result)===payload.resultSha256,"La reproducción de la corrida no coincide.");
 return result;
}
