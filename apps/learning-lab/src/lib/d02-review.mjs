import {createHash} from "node:crypto";
import {evaluate,REFERENCE,VERSION} from "./motor-d02.mjs";
import {evaluate as evaluateV1,VERSION as VERSION_V1} from "./motor-d02-v1.mjs";
import {longitudinalEvidence} from "./d02-longitudinal.mjs";
import {objectiveCoverage} from "./pilot-objective-coverage.mjs";
import {TAXONOMY} from "./d02-taxonomy.mjs";
import {lastCatalogPublication,frozenCatalog} from "./d02-catalog.mjs";
import {normalizeRelationships,projectRelationships,RelationshipInvalid} from "./pilot-narrative-relationships.mjs";
import {normalizeFluencyEvidence,projectFluencyEvidence,FluencyInvalid} from "./pilot-fluency.mjs";
import {normalizeSourceNote,prepareSourceNote,resolveSourceNotes,NoteInvalid,NoteConflict} from "./pilot-source-notes.mjs";
import {reviewedFindings,matchingFinding,staleFindingObservations} from "./pilot-finding-link.mjs";
import {normalizeLanguage,prepareLanguage,resolveLanguageEvents,LanguageInvalid,LanguageConflict} from "./pilot-language-core.mjs";
import {normalizeInteractionReview,prepareInteractionReview,resolveInteractionCorpus,InteractionInvalid,InteractionConflict} from "./pilot-interaction-corpus.mjs";

export class D02Invalid extends Error {}
export class D02Conflict extends Error {}
const fail=(ok,msg)=>{if(!ok)throw new D02Invalid(msg);};
const conflict=(ok,msg)=>{if(!ok)throw new D02Conflict(msg);};
/** @template T @param {()=>T} fn @returns {T} */
function noteGuard(fn){try{return fn();}catch(e){if(e instanceof NoteInvalid)throw new D02Invalid(e.message);if(e instanceof NoteConflict)throw new D02Conflict(e.message);throw e;}}
/** @template T @param {()=>T} fn @returns {T} */
function fluencyGuard(fn){try{return fn();}catch(e){if(e instanceof FluencyInvalid)throw new D02Invalid(e.message);throw e;}}
/** @template T @param {()=>T} fn @returns {T} */
function relationshipGuard(fn){try{return fn();}catch(e){if(e instanceof RelationshipInvalid)throw new D02Invalid(e.message);throw e;}}
function languageGuard(fn){try{return fn();}catch(e){if(e instanceof LanguageInvalid)throw new D02Invalid(e.message);if(e instanceof LanguageConflict)throw new D02Conflict(e.message);throw e;}}
function interactionGuard(fn){try{return fn();}catch(e){if(e instanceof InteractionInvalid)throw new D02Invalid(e.message);if(e instanceof InteractionConflict)throw new D02Conflict(e.message);throw e;}}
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
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const headOf=events=>digest(events.map(e=>e.id).sort());
const EMPTY=headOf([]);
const compareFields=x=>[x.comparisonKey,x.taskClass,x.context,x.modality,x.language,x.help];
const cohortOf=x=>JSON.stringify([x.areaId,...compareFields(x)]);
const phaseOf=x=>x.phase??"base";
const dateOrNull=x=>{if(x===null)return null;fail(typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x,"Fecha de grabación no acreditada.");return x;};
function areasOf(v){
 fail(Array.isArray(v)&&v.length>=1&&v.length<=12,"La rúbrica requiere 1 a 12 criterios.");
 const areas=v.map(a=>{fail(obj(a)&&id(a.id),"Identificador de área inválido.");const legacy={id:a.id,goalIndex:number(a.goalIndex,0,5),criterion:str(a.criterion,400),exercise:str(a.exercise,500),relevance:number(a.relevance,0,2),practiceUtility:number(a.practiceUtility,0,2)};return a.taxonomy===undefined?legacy:{...legacy,taxonomy:choice(a.taxonomy,Object.keys(TAXONOMY))};});
 fail(new Set(areas.map(a=>a.id)).size===areas.length,"Áreas duplicadas.");
 return areas;
}
export function normalizeD02(v){
 fail(obj(v)&&uuid(v.requestId)&&hex(v.expectedHead)&&(id(v.goalId)||["source-note","practice-source","interaction-review"].includes(v.kind)&&v.goalId===null)&&v.confirm===true,"Solicitud D02 inválida o sin confirmación docente.");
 const core={kind:v.kind,requestId:v.requestId.toLowerCase(),expectedHead:v.expectedHead,goalId:v.goalId,confirm:true};
 if(v.kind==="source-note")return noteGuard(()=>normalizeSourceNote(v,core));
 if(v.kind==="interaction-review")return interactionGuard(()=>normalizeInteractionReview(v,core));
 if(["language-request","language-result","language-review"].includes(v.kind))return languageGuard(()=>normalizeLanguage(v,core));
 if(v.kind==="rubric"||v.kind==="rubric-draft"){
  const request={...core,baseId:ref(v.baseId,true),areas:areasOf(v.areas)};
  // Existing rubric records must retain their original serialized shape.
  if(v.kind==="rubric"&&v.draftId!==undefined)return{...request,draftId:ref(v.draftId,true)};
  return request;
 }
 if(v.kind==="practice-source"){
  fail(v.reviewedSession===true,"Revisa la procedencia y fecha de la sesión de práctica.");
  return{...core,sampleId:ref(v.sampleId),recordedDate:dateOrNull(v.recordedDate),sessionReason:str(v.sessionReason,800),reviewedSession:true};
 }
 if(v.kind==="intervention"){
  fail(v.performed===true,"Registra una intervención efectivamente realizada, no una intención.");
  const intervention={...core,rubricId:ref(v.rubricId),runId:ref(v.runId),cohort:str(v.cohort,1000),order:number(v.order,0,1000000),performedDate:dateOrNull(v.performedDate),strategy:str(v.strategy,800),exercise:str(v.exercise,800),newTask:str(v.newTask,800),effort:str(v.effort,800),performed:true};return v.planAgreementId===undefined?intervention:{...intervention,planAgreementId:ref(v.planAgreementId)};
 }
 if(v.kind==="observation"){
  fail(uuid(v.logicalId)&&v.listened===true,"Confirma escucha del original y revisión.");
  const startMs=number(v.startMs,0,86400000),endMs=number(v.endMs,1,86400000);
  fail(endMs>startMs,"Intervalo inválido.");
  const legacy={...core,rubricId:ref(v.rubricId),logicalId:v.logicalId.toLowerCase(),baseId:ref(v.baseId,true),sourceId:ref(v.sourceId),areaId:ref(v.areaId),productionId:ref(v.productionId),order:number(v.order,0,1000000),startMs,endMs,taskClass:str(v.taskClass,150),context:str(v.context,250),modality:str(v.modality,80),comparisonKey:str(v.comparisonKey,150),language:str(v.language,60),help:choice(v.help,["none","documented","unknown"]),speaker:choice(v.speaker,["student","teacher","unknown"]),attribution:choice(v.attribution,["teacher-reviewed","unresolved"]),quality:choice(v.quality,["adequate","insufficient","unknown"]),coverage:choice(v.coverage,["complete","partial","unknown"]),opportunity:choice(v.opportunity,["eligible","not-eligible","unknown"]),outcome:choice(v.outcome,["success","difficulty","insufficient"]),independent:bool(v.independent),impact:number(v.impact,0,2),reason:str(v.reason,800),listened:true};
  const link={...(v.languageEvidence===undefined?{}:{languageEvidence:{analysisReviewId:ref(v.languageEvidence?.analysisReviewId),findingId:ref(v.languageEvidence?.findingId)}}),...(v.fluencyEvidence===undefined?{}:{fluencyEvidence:fluencyGuard(()=>normalizeFluencyEvidence(v.fluencyEvidence))})};
  if(v.phase===undefined&&v.interventionId===undefined)return{...legacy,...link};
  const phase=choice(v.phase,["base","new","followup"]),interventionId=ref(v.interventionId,true);
  fail((phase==="base")===(interventionId===null),"Fase e intervención incoherentes.");
  return{...legacy,phase,interventionId,...link};
 }
 if(v.kind==="publication"||v.kind==="report-draft"){
  fail(v.reviewed===(v.kind==="publication")&&Array.isArray(v.cohorts)&&v.cohorts.length>=1&&v.cohorts.length<=12,"Selecciona evidencia y confirma la revisión docente.");
  const cohorts=v.cohorts.map(c=>str(c,1000));
  fail(new Set(cohorts).size===cohorts.length,"Grupos de evidencia duplicados.");
  const publication={...core,rubricId:ref(v.rubricId),baseId:ref(v.baseId,true),runId:ref(v.runId),cohorts,teacherNote:str(v.teacherNote,1200),nextStep:str(v.nextStep,1200),reviewed:v.kind==="publication"};
  const link=v.kind==="publication"&&v.draftId!==undefined?{draftId:ref(v.draftId)}:{};
  // Old publication requests and payloads must continue to replay byte for byte.
  if(v.reportFormat===undefined){fail(v.relationships===undefined,"La relación revisada requiere el informe longitudinal.");return{...publication,...link};}
  fail(v.reportFormat==="longitudinal-v1","Formato de informe desconocido.");
  const longitudinal={...publication,reportFormat:v.reportFormat,exercise:str(v.exercise,800),successMeasure:str(v.successMeasure,500)};
  const relationships=v.relationships===undefined?{}:{relationships:relationshipGuard(()=>normalizeRelationships(v.relationships))};
  if(v.plan===undefined)return{...longitudinal,...relationships,...link};
  const p=v.plan;
  fail(obj(p)&&Array.isArray(p.steps)&&p.steps.length>=1&&p.steps.length<=8,"Delimita de uno a ocho pasos de la actividad.");
  const plan={objective:str(p.objective,500),rationale:str(p.rationale,800),steps:p.steps.map(s=>str(s,400)),materials:str(p.materials,600),evidence:str(p.evidence,500),comparison:str(p.comparison,500)};
  return{...longitudinal,plan,...relationships,...link};
 }
 if(v.kind==="withdraw-publication")return{...core,rubricId:ref(v.rubricId),baseId:ref(v.baseId)};
 if(v.kind==="run")return{...core,rubricId:ref(v.rubricId)};
 throw new D02Invalid("Operación D02 no permitida.");
}
// An explicit, immutable teacher-reviewed projection. No raw run, source IDs, private notes,
 // intervention ledger, traces or authentication data are published.
export function projectD02Publication(request,run){
 fail(run&&run.id===request.runId&&run.request.goalId===request.goalId&&run.request.rubricId===request.rubricId&&run.payload.engine===VERSION,"Selecciona una corrida revisada del motor vigente.");
 const result=replayD02(run.payload),input=run.payload.input;
 const items=request.cohorts.map(cohort=>{
  const m=result.measurements.find(x=>x.cohort===cohort),c=result.candidates.find(x=>x.cohort===cohort);
  const area=m&&input.rubric.areas.find(a=>a.id===m.areaId);
  fail(m&&c&&area&&m.comparison&&m.denominator>0,"Publica solo grupos con oportunidades observadas y revisadas.");
  const {taskClass,context,modality,language,help}=m.comparison;
  const item={criterion:area.criterion,comparison:{taskClass,context,modality,language,help},successes:m.successes,difficulties:m.difficulties,denominator:m.denominator,insufficient:m.insufficient,excluded:m.excluded,state:c.state,recurrence:c.recurrence,transfers:c.transfers};
  return request.reportFormat==="longitudinal-v1"?{...item,series:longitudinalEvidence(input,result,cohort),...(area.taxonomy?{taxonomy:area.taxonomy}:{})}:item;
 });
 const published={status:"published-teacher-reviewed",runId:run.id,resultSha256:run.payload.resultSha256,goalVersion:input.goal.version,rubricVersion:input.rubric.version,engine:run.payload.engine,items,teacherNote:request.teacherNote,nextStep:request.nextStep};
 return request.reportFormat==="longitudinal-v1"?{...published,reportFormat:request.reportFormat,exercise:request.exercise,successMeasure:request.successMeasure,...(request.plan?{plan:request.plan}:{}),...(request.relationships?{relationships:relationshipGuard(()=>projectRelationships(request.relationships,request.cohorts,input,result))}:{})}:published;
}
function reportContent(r){
 return Object.fromEntries(Object.entries(r).filter(([k])=>!["kind","requestId","expectedHead","confirm","reviewed","draftId"].includes(k)));
}
function publicationHistory(chain){
 const runs=new Map(),latest=new Map(),drafts=new Map(),history=[];let version=0;
 for(const e of chain){
  const r=e.request;
  if(r.kind==="run"){runs.set(e.id,e);continue;}
  if(!["report-draft","publication","withdraw-publication"].includes(r.kind))continue;
  const scope=JSON.stringify([r.goalId,r.rubricId]),prior=latest.get(scope);
  conflict(r.baseId===(prior?.id??null),"Historial de publicación D02 incoherente.");
  const entry={id:e.id,kind:r.kind,createdAt:e.createdAt,author:e.actor,request:r,payload:e.payload,version:0,status:""};
  if(r.kind==="report-draft"){
   const expected={...projectD02Publication(r,runs.get(r.runId)),status:"draft-not-published"};
   fail(same(e.payload,expected),"Borrador no coincide con la evidencia.");
   entry.version=version+1;entry.status="draft-not-published";
   const previous=drafts.get(scope);if(previous)previous.status="superseded";
   drafts.set(scope,entry);
  }else if(r.kind==="publication"){
   fail(same(e.payload,projectD02Publication(r,runs.get(r.runId))),"Publicación no coincide con su evidencia revisada.");
   const draft=drafts.get(scope);
   if(r.draftId!==undefined)fail(draft?.id===r.draftId&&same(reportContent(draft.request),reportContent(r)),"Publicación no coincide con el borrador exacto.");
   if(draft){draft.status=r.draftId===draft.id?"used":"superseded";drafts.delete(scope);}
   const prev=history.find(x=>x.id===prior?.id);if(prev&&prev.kind==="publication")prev.status="superseded";
   entry.version=++version;entry.status="published";latest.set(scope,e);
  }else{
   fail(prior?.request.kind==="publication"&&same(e.payload,{status:"withdrawn",publicationId:prior.id}),"Retirada de publicación no acreditada.");
   const prev=history.find(x=>x.id===prior.id);fail(prev,"Publicación no recuperada.");prev.status="withdrawn";
   entry.version=prev.version;entry.status="withdrawal";latest.set(scope,e);
   const draft=drafts.get(scope);if(draft){draft.status="superseded";drafts.delete(scope);}
  }
  history.push(entry);
 }
 return{latest,drafts,history};
}
// A published report is an immutable cut. New evidence alone does not revoke
// that cut. A correction of a relied-on observation, lost original identity,
// or superseded linguistic provenance requires a fresh explicit teacher review.
// Conservatively check the whole run: cross-cohort duplicate exclusions and
// the teacher's interpretation may depend on more than the published groups.
export function publicationEvidenceIssues(publication,run,history,observations,sources,findings){
 if(publication?.request.kind!=="publication")return [];
 if(!run||run.id!==publication.request.runId)return [{reason:"run-unavailable"}];
 const prior=new Map(history.map(e=>[e.id,e])),current=new Map(observations.map(e=>[e.request.logicalId,e.id]));
 const registry=new Map(sources.map(s=>[s.id,s])),recorded=new Map(run.payload.input.sources.map(s=>[s.id,s]));
 const issues=[];
 for(const o of run.payload.input.observations){
  const old=prior.get(o.id),s=registry.get(o.sourceId),original=recorded.get(o.sourceId);
  if(!old||current.get(old.request.logicalId)!==o.id)issues.push({observationId:o.id,reason:"observation-superseded"});
  if(!s||!original||s.kind!==original.kind||s.sha256!==o.sourceSha256||s.sha256!==original.sha256||s.sessionId!==o.sessionId||s.sessionId!==original.sessionId||s.durationMs!==original.durationMs||o.endMs>s.durationMs)issues.push({observationId:o.id,reason:"source-unavailable"});
  if(o.languageEvidence&&JSON.stringify(matchingFinding(findings,o.languageEvidence))!==JSON.stringify(o.languageEvidence))issues.push({observationId:o.id,reason:"linguistic-review-superseded"});
 }
 return issues;
}
export function studentD02Report(state){
 const event=state.publication;
 if(!event||event.request.kind!=="publication")return{status:"empty"};
 if(state.publicationIssues?.length)return{status:"review-required"};
 const p=event.payload;
 // Deliberately enumerate only fields approved for the student's own report.
 const review=state.reportHistory?.find(e=>e.id===event.id&&e.kind==="publication");
 return{status:"published",createdAt:event.createdAt,...(review?{review:{version:review.version,author:"owner",reviewedAt:review.createdAt}}:{}),goalVersion:p.goalVersion,rubricVersion:p.rubricVersion,items:p.items.map(item=>({criterion:item.criterion,comparison:{taskClass:item.comparison.taskClass,context:item.comparison.context,modality:item.comparison.modality,language:item.comparison.language,help:item.comparison.help},successes:item.successes,difficulties:item.difficulties,denominator:item.denominator,insufficient:item.insufficient,excluded:item.excluded,state:item.state,recurrence:item.recurrence,transfers:item.transfers,...(p.reportFormat==="longitudinal-v1"?{series:item.series.map(s=>({order:s.order,phase:s.phase,successes:s.successes,difficulties:s.difficulties,denominator:s.denominator})),...(item.taxonomy?{taxonomy:item.taxonomy}:{})}:{})})),teacherNote:p.teacherNote,nextStep:p.nextStep,...(p.reportFormat==="longitudinal-v1"&&p.relationships?{relationships:p.relationships.map(r=>({narrativeItem:r.narrativeItem,supportItem:r.supportItem,supportTaxonomy:r.supportTaxonomy,productionCount:r.productionCount,interpretation:r.interpretation,limitations:r.limitations,scope:r.scope}))}:{}),...(p.reportFormat==="longitudinal-v1"?{exercise:p.exercise,successMeasure:p.successMeasure,planId:event.id,...(p.plan?{plan:{objective:p.plan.objective,rationale:p.plan.rationale,steps:[...p.plan.steps],materials:p.plan.materials,evidence:p.plan.evidence,comparison:p.plan.comparison}}:{})}:{})};
}
export function resolveD02(events,currentGoal,sources,practiceSamples=[],exchangeRecords=[]){
 fail(Array.isArray(events)&&Array.isArray(sources)&&Array.isArray(practiceSamples),"Expediente D02 inválido.");
 conflict(new Set(events.map(e=>e.id)).size===events.length&&new Set(events.map(e=>e.request.requestId)).size===events.length,"Registros D02 duplicados.");
 const chain=[],remaining=new Map(events.map(e=>[e.id,e]));let head=EMPTY;
 while(remaining.size){
  const next=[...remaining.values()].filter(e=>e.request.expectedHead===head);
  conflict(next.length===1,"Historial D02 bifurcado o incompleto; requiere reconciliación.");
  const e=next[0];
  fail(id(e.id)&&e.actor==="owner"&&obj(e.payload)&&same(normalizeD02(e.request),e.request),"Registro D02 inválido.");
  remaining.delete(e.id);chain.push(e);head=headOf(chain);
 }
 const goals=currentGoal?{id:currentGoal.publication.id,version:currentGoal.version,targetLanguage:currentGoal.proposal.content.targetLanguage,supportLanguage:currentGoal.proposal.content.supportLanguage,objectives:currentGoal.proposal.content.objectives}:null;
 const scoped=chain.filter(e=>e.request.goalId===goals?.id);
 const rubrics=scoped.filter(e=>e.request.kind==="rubric"),currentRubric=rubrics.at(-1)||null;
 const reports=publicationHistory(chain),reportScope=JSON.stringify([goals?.id,currentRubric?.id]);
 const publication=reports.latest.get(reportScope)??null;
 const reportDraft=reports.drafts.get(reportScope)??null;
 for(const entry of reports.history)if(entry.kind==="publication"&&entry.status==="published"&&entry.id!==publication?.id)entry.status="historical";
 const catalogPublication=lastCatalogPublication(chain);
 const language=languageGuard(()=>resolveLanguageEvents(chain,goals?.id));
 // Verify the new additive measurement projection, including historical revisions.
 const recordedRubrics=new Map(chain.filter(e=>e.request.kind==="rubric").map(e=>[e.id,e]));
 for(const e of chain){
  if(e.request.kind!=="observation")continue;
  const r=e.request,p=e.payload;
  if(r.fluencyEvidence===undefined){fail(p.fluencyEvidence===undefined,"Medición de fluidez sin solicitud revisada.");continue;}
  const area=recordedRubrics.get(r.rubricId)?.payload.areas.find(a=>a.id===r.areaId);
  fail(["areaId","language","modality","speaker","attribution","quality","coverage","independent","help","startMs","endMs"].every(k=>r[k]===p[k]),"La medición no corresponde a la observación registrada.");
  fail(same(p.fluencyEvidence,fluencyGuard(()=>projectFluencyEvidence(r.fluencyEvidence,p,area,r.language))),"La medición de fluidez conservada no coincide con su revisión.");
 }
 const drafts=scoped.filter(e=>e.request.kind==="rubric-draft"&&e.request.baseId===(currentRubric?.id??null));
 const histories=scoped.filter(e=>e.request.kind==="observation"&&e.request.rubricId===currentRubric?.id);
 const latest=new Map();for(const e of histories)latest.set(e.request.logicalId,e);
 const interventions=scoped.filter(e=>e.request.kind==="intervention"&&e.request.rubricId===currentRubric?.id);
 const originals=sources.filter(s=>s.kind==="formal-original");
 const registered=chain.filter(e=>e.request.kind==="practice-source");
 conflict(new Set(registered.map(e=>e.request.sampleId)).size===registered.length,"Prácticas acreditadas duplicadas.");
 const practiceSources=[],practiceIssues=[];
 for(const e of registered){
  const s=practiceSamples.find(x=>x.id===e.request.sampleId),p=e.payload;
  if(!s||p.id!==s.id||p.sha256!==s.sha256||p.sizeBytes!==s.sizeBytes||p.mimeType!==s.mimeType||(p.task!==undefined&&p.task!==s.task)||p.planAgreementId!==s.planAgreementId||p.kind!=="practice-original"||!whole(p.durationMs,1,86400000)||p.recordedDate!==e.request.recordedDate||p.sessionId!==("practice-day-"+(p.recordedDate??"undated"))||!id(p.id)){
   practiceIssues.push({id:e.request.sampleId,reason:"Fuente acreditada ya no coincide con el expediente privado."});continue;
  }
  practiceSources.push({...p,task:s.task,title:(s.task?.startsWith("plan-")?"Práctica acordada":s.task==="language-question-v1"?"Duda lingüística":"Práctica autónoma")+" · "+(p.recordedDate??"fecha no acreditada"),slot:"practice",receiptId:e.id});
 }
 const allSources=[...originals,...practiceSources];
 const interactionCorpus=interactionGuard(()=>resolveInteractionCorpus(chain,exchangeRecords));
 fail(new Set(allSources.map(s=>s.id)).size===allSources.length,"Registro de originales ambiguo.");
 const notes=noteGuard(()=>resolveSourceNotes(chain,allSources));
 const findings=reviewedFindings({language,sources:allSources,rubric:currentRubric});
 const staleFindings=staleFindingObservations([...latest.values()],findings);
 const publicationIssues=publicationEvidenceIssues(publication,chain.find(e=>e.id===publication?.request.runId&&e.request.kind==="run"),histories,[...latest.values()],allSources,findings);
 // A new rubric or goal changes the current report, not the last explicit
 // category publication. Recheck the historical evidence in its own scope.
 let catalogIssues=publicationIssues;
 if(catalogPublication?.request.kind==="publication"&&catalogPublication.id!==publication?.id){
  const cr=catalogPublication.request;
  const ch=chain.filter(e=>e.request.kind==="observation"&&e.request.goalId===cr.goalId&&e.request.rubricId===cr.rubricId);
  const latestCatalog=new Map();for(const e of ch)latestCatalog.set(e.request.logicalId,e);
  const historicRubric=recordedRubrics.get(cr.rubricId);
  const historicFindings=reviewedFindings({language:languageGuard(()=>resolveLanguageEvents(chain,cr.goalId)),sources:allSources,rubric:historicRubric});
  catalogIssues=historicRubric?publicationEvidenceIssues(catalogPublication,chain.find(e=>e.id===cr.runId&&e.request.kind==="run"),ch,[...latestCatalog.values()],allSources,historicFindings):[{reason:"rubric-unavailable"}];
 }
 const catalog=frozenCatalog(catalogPublication,catalogIssues);
 const runs=chain.filter(e=>e.request.kind==="run").map(e=>({id:e.id,request:e.request,createdAt:e.createdAt,payload:e.payload}));
 const coverage=objectiveCoverage({goal:goals,rubric:currentRubric,observations:[...latest.values()],interventions,runs,sources:allSources,reviewedFindings:findings,staleFindingObservations:staleFindings});
 return{head,interactionCorpus,reportHistory:reports.history,reportDraft,objectiveCoverage:coverage,goal:goals,rubric:currentRubric,rubrics,drafts,publication,publicationIssues,catalog,catalogPublication:catalogPublication?{id:catalogPublication.id,createdAt:catalogPublication.createdAt,request:{kind:catalogPublication.request.kind,goalId:catalogPublication.request.goalId,rubricId:catalogPublication.request.rubricId}}:null,language,reviewedFindings:findings,staleFindingObservations:staleFindings,sourceNotes:notes.sourceNotes,sourceNoteHistory:notes.sourceNoteHistory,observations:[...latest.values()].sort((a,b)=>a.id.localeCompare(b.id)),history:histories,interventions,runs,sources:allSources,practiceSamples:practiceSamples.map(s=>({id:s.id,createdAt:s.createdAt,mimeType:s.mimeType,sizeBytes:s.sizeBytes,sha256:s.sha256,task:s.task,...(s.planAgreementId?{planAgreementId:s.planAgreementId}:{}),registered:registered.some(e=>e.request.sampleId===s.id)})),practiceIssues};
}
/** @param {any} request @param {any} state @param {{id:string,sha256:string,sizeBytes:number,mimeType:string,durationMs:number,durationMethod:string,task?:string,planAgreementId?:string}|null} [verifiedPractice] @param {{claim?:string,raw?:unknown,error?:string}|null} [languageContext] */
export function prepareD02(request,state,verifiedPractice=null,languageContext=null){
 const r=normalizeD02(request);
 conflict(r.expectedHead===state.head,"El expediente cambió. Actualiza y vuelve a revisar.");
 if(r.kind==="source-note")return noteGuard(()=>prepareSourceNote(r,state));
 if(r.kind==="interaction-review")return interactionGuard(()=>prepareInteractionReview(r,state));
 // Withdrawal is always possible for the exact current or still-visible frozen cut.
 // This exception grants no permission to write observations under historical rubrics.
 if(r.kind==="withdraw-publication"){
  const prior=[state.publication,state.catalogPublication].find(e=>e?.request.kind==="publication"&&e.id===r.baseId&&e.request.goalId===r.goalId&&e.request.rubricId===r.rubricId);
  conflict(prior,"La publicación cambió. Actualiza y vuelve a revisar.");
  return{status:"withdrawn",publicationId:prior.id};
 }
 if(r.kind==="practice-source"){
  conflict(r.goalId===(state.goal?.id??null),"El contexto de objetivo cambió.");
  const s=(state.practiceSamples??[]).find(x=>x.id===r.sampleId);
  fail(s&&!s.registered,"La práctica no está disponible o ya tiene acreditación.");
  const p=verifiedPractice;
  fail(p&&p.id===s.id&&p.sha256===s.sha256&&p.sizeBytes===s.sizeBytes&&p.mimeType===s.mimeType&&whole(p.durationMs,1,86400000)&&typeof p.durationMethod==="string","No se acreditó la duración del original.");
  fail(p.task===s.task||p.task===undefined&&!s.planAgreementId,"La actividad de la práctica cambió.");
  fail(p.planAgreementId===s.planAgreementId,"El acuerdo de la práctica cambió.");
  return{id:s.id,sha256:s.sha256,sizeBytes:s.sizeBytes,mimeType:s.mimeType,durationMs:p.durationMs,durationMethod:p.durationMethod,kind:"practice-original",recordedDate:r.recordedDate,sessionId:"practice-day-"+(r.recordedDate??"undated"),sessionReason:r.sessionReason,...(s.task?{task:s.task}:{}),...(s.planAgreementId?{planAgreementId:s.planAgreementId}:{})};
 }
 const g=state.goal;fail(g&&g.id===r.goalId,"Se requiere un objetivo publicado y acordado vigente.");
 if(["language-request","language-result","language-review"].includes(r.kind))return languageGuard(()=>prepareLanguage(r,state,languageContext));
 if(r.kind==="rubric"||r.kind==="rubric-draft"){
  conflict(r.baseId===(state.rubric?.id??null),"La versión de rúbrica cambió.");
  fail(r.areas.every(a=>a.goalIndex<g.objectives.length),"El área no pertenece al objetivo aprobado.");
  if(r.kind==="rubric"&&r.draftId){
   const draft=(state.drafts??[]).find(x=>x.id===r.draftId);
   fail(draft&&same(draft.request.areas,r.areas),"El borrador seleccionado no coincide con la rúbrica revisada.");
  }
  const p={version:state.rubrics.length+1,goalId:g.id,goalVersion:g.version,scale:"binary-reviewed-opportunity",areas:r.areas.map(a=>({...a,approvedCriterion:g.objectives[a.goalIndex].criterion}))};
  return r.kind==="rubric-draft"?{...p,status:"draft-not-approved"}:p;
 }
 const rb=state.rubric;fail(rb&&r.rubricId===rb.id,"Selecciona la rúbrica vigente.");
 if(["run","publication","report-draft","intervention"].includes(r.kind))fail(staleFindingObservations(state.observations,reviewedFindings(state)).length===0,"Una observación conserva una revisión lingüística sustituida. Revisa la evidencia antes de calcular, intervenir o publicar.");
 const activeInterventions=state.interventions??[];
 if(r.kind==="publication"||r.kind==="report-draft"){
  const prior=state.publication;
  if(r.kind==="publication"&&r.draftId!==undefined)conflict(state.reportDraft?.id===r.draftId&&same(reportContent(state.reportDraft.request),reportContent(r)),"El borrador exacto cambió. Revisa antes de publicar.");
  conflict(r.baseId===(prior?.id??null),"La publicación cambió. Actualiza y vuelve a revisar.");
  const run=state.runs.filter(x=>x.request.goalId===g.id&&x.request.rubricId===rb.id).at(-1);
  fail(run&&run.id===r.runId,"Selecciona la última corrida vigente y revisada.");
  const currentIds=state.observations.map(e=>e.id).sort(),previousIds=run.payload.input.observations.map(o=>o.id).sort();
  const currentActions=activeInterventions.map(e=>e.id).sort(),previousActions=run.payload.input.interventions.map(i=>i.id).sort();
  conflict(same(currentIds,previousIds)&&same(currentActions,previousActions),"La evidencia cambió; calcula una corrida nueva antes de publicar.");
  fail(run.payload.input.observations.every(o=>state.sources.some(s=>s.id===o.sourceId&&s.sha256===o.sourceSha256&&s.sessionId===o.sessionId&&o.endMs<=s.durationMs)),"Una fuente revisada ya no está acreditada.");
  const result=projectD02Publication(r,run);
  return r.kind==="report-draft"?{...result,status:"draft-not-published"}:result;
 }
 if(r.kind==="intervention"){
  const runs=state.runs.filter(x=>x.request.goalId===g.id&&x.request.rubricId===rb.id);
  const run=runs.at(-1);fail(run&&run.id===r.runId,"Selecciona la última corrida vigente y revisada.");
  replayD02(run.payload);
  fail(run.payload.engine===VERSION,"Calcula una corrida con el motor vigente antes de intervenir; la anterior se conserva íntegra.");
  const currentIds=state.observations.map(e=>e.id).sort(),previousIds=run.payload.input.observations.map(o=>o.id).sort();
  const currentInterventions=activeInterventions.map(e=>e.id).sort(),previousInterventions=run.payload.input.interventions.map(i=>i.id).sort();
  conflict(same(currentIds,previousIds)&&same(currentInterventions,previousInterventions),"La evidencia cambió; calcula una nueva corrida antes de intervenir.");
  fail(run.payload.input.observations.every(o=>state.sources.some(s=>s.id===o.sourceId&&s.sha256===o.sourceSha256&&s.sessionId===o.sessionId&&o.endMs<=s.durationMs)),"Una fuente revisada ya no está acreditada.");
  const candidate=run.payload.result.candidates.find(c=>c.cohort===r.cohort);
  const measurement=run.payload.result.measurements.find(m=>m.cohort===r.cohort);
  fail(candidate&&["corroborated","reopened"].includes(candidate.state)&&measurement?.comparison&&measurement.comparison.help==="none","La intervención requiere dificultad corroborada y línea base comparable sin ayuda.");
  fail(r.order>run.payload.input.cut&&r.performedDate!==null,"La intervención debe ser posterior al corte de evidencia y tener fecha acreditada.");
  const previous=activeInterventions.filter(a=>a.payload.cohort===r.cohort).at(-1);
  fail(!previous||(candidate.state==="reopened"&&candidate.interventionId===previous.id&&r.performedDate>=previous.payload.performedDate),"La intervención previa requiere seguimiento y recaída acreditada antes de repetirla.");
  fail(!state.observations.some(e=>cohortOf(e.payload)===r.cohort&&state.sources.find(s=>s.id===e.payload.sourceId)?.recordedDate>r.performedDate),"La fecha de intervención precede evidencia ya revisada.");
  const c=measurement.comparison;
  let agreement={};
  if(r.planAgreementId!==undefined){
   const plan=state.publication,decision=state.planDecision;
   fail(!state.publicationIssues?.length&&plan?.request.kind==="publication"&&plan.request.reportFormat==="longitudinal-v1"&&plan.request.cohorts.includes(r.cohort)&&decision?.id===r.planAgreementId&&decision.planId===plan.id&&decision.decision==="agree","El acuerdo no pertenece al plan vigente o criterio de la intervención.");
   agreement={planAgreementId:decision.id,publicationId:plan.id};
  }
  return{areaId:candidate.areaId,goalId:g.id,goalVersion:g.version,rubricId:rb.id,rubricVersion:rb.payload.version,comparisonKey:c.key,taskClass:c.taskClass,context:c.context,modality:c.modality,language:c.language,help:c.help,order:r.order,performedDate:r.performedDate,reviewed:true,baselineRunId:run.id,baselineResultSha256:run.payload.resultSha256,cohort:r.cohort,strategy:r.strategy,exercise:r.exercise,newTask:r.newTask,effort:r.effort,performed:true,...agreement};
 }
 if(r.kind==="observation"){
  const old=state.observations.find(e=>e.request.logicalId===r.logicalId);
  conflict(r.baseId===(old?.id??null),"La revisión de la observación cambió.");
  const s=state.sources.find(x=>x.id===r.sourceId);
  fail(s&&hex(s.sha256)&&whole(s.durationMs,1,86400000)&&r.endMs<=s.durationMs,"El intervalo no pertenece a un original histórico verificado o práctica acreditada.");
  fail(rb.payload.areas.some(a=>a.id===r.areaId),"Área ajena a la rúbrica.");
  fail([g.targetLanguage,g.supportLanguage,"unknown"].filter(Boolean).includes(r.language),"Idioma no identificado en el objetivo.");
  if(r.outcome!=="insufficient")fail(r.attribution==="teacher-reviewed"&&r.speaker==="student"&&r.quality==="adequate"&&r.coverage==="complete"&&r.opportunity==="eligible"&&r.language===g.targetLanguage&&r.independent&&r.help!=="unknown","No se puede puntuar evidencia no elegible o insuficiente.");
  const phase=phaseOf(r),interventionId=r.interventionId??null;
  if(old)conflict(phaseOf(old.payload)===phase&&(old.payload.interventionId??null)===interventionId,"No reclasifiques retrospectivamente una producción; conserva su fase.");
  if(phase==="base"){
   const frozen=activeInterventions.some(a=>a.payload.cohort===cohortOf(r)||(old&&a.payload.cohort===cohortOf(old.payload)));
   conflict(!frozen,"La línea base de este grupo ya fundamenta una intervención; conserva la versión y revisa una nueva rúbrica si es necesario.");
  }else{
   const a=activeInterventions.find(x=>x.id===interventionId);
   fail(a&&a.payload.cohort===cohortOf(r)&&r.order>a.payload.order&&r.help==="none","La producción nueva debe ser posterior y comparable con una intervención revisada.");
   fail(typeof s.recordedDate==="string"&&s.recordedDate>=a.payload.performedDate,"No se acredita transferencia con una fecha de grabación desconocida o anterior a la intervención.");
   if(s.kind==="practice-original"&&s.task?.startsWith("plan-"))fail(s.task==="plan-"+a.payload.publicationId&&Boolean(s.planAgreementId)&&s.planAgreementId===a.payload.planAgreementId,"La práctica no corresponde al acuerdo exacto de esta intervención; conserva el original y revisa su procedencia.");
   if(phase==="followup")fail(!state.observations.some(e=>e.id!==old?.id&&e.payload.interventionId===interventionId&&e.payload.phase==="new"&&e.payload.order<r.order&&state.sources.find(x=>x.id===e.payload.sourceId)?.recordedDate>s.recordedDate),"La fecha de seguimiento precede la producción nueva.");
   fail(!state.observations.some(e=>e.id!==old?.id&&e.payload.areaId===r.areaId&&e.payload.productionId===r.productionId&&phaseOf(e.payload)!==phase),"No reutilices una producción previa en otra fase.");
  }
  for(const e of state.observations){if(e.id===old?.id||cohortOf(e.payload)!==cohortOf(r))continue;const otherDate=state.sources.find(x=>x.id===e.payload.sourceId)?.recordedDate;if(typeof s.recordedDate==="string"&&typeof otherDate==="string")fail(s.recordedDate===otherDate||(s.recordedDate>otherDate?r.order>e.payload.order:r.order<e.payload.order),"Orden incompatible con fechas de grabación acreditadas.");}
  const p={order:r.order,productionId:r.productionId,sessionId:s.sessionId,sourceId:s.id,sourceSha256:s.sha256,startMs:r.startMs,endMs:r.endMs,areaId:r.areaId,goalId:g.id,goalVersion:g.version,rubricId:rb.id,rubricVersion:rb.payload.version,taskClass:r.taskClass,context:r.context,modality:r.modality,comparisonKey:r.comparisonKey,language:r.language,help:r.help,phase,speaker:r.speaker,attribution:r.attribution,quality:r.quality,coverage:r.coverage,opportunity:r.opportunity,outcome:r.outcome,independent:r.independent,impact:r.impact,reason:r.reason,reviewedBy:"owner"};
  let link={};
  if(r.languageEvidence!==undefined){
   const proof=matchingFinding(reviewedFindings(state),r.languageEvidence);
   fail(proof&&proof.sourceId===s.id&&proof.sourceSha256===s.sha256&&proof.criterionId===r.areaId&&r.speaker==="student"&&r.attribution==="teacher-reviewed"&&r.startMs>=proof.segmentStartMs&&r.endMs<=proof.segmentEndMs&&r.startMs<=proof.findingTimeMs&&r.endMs>=proof.findingTimeMs,"El vínculo no coincide con un hallazgo lingüístico vigente, su original, criterio e intervalo.");
   link={languageEvidence:proof};
  }
  const fluency=r.fluencyEvidence===undefined?{}:{fluencyEvidence:fluencyGuard(()=>projectFluencyEvidence(r.fluencyEvidence,p,rb.payload.areas.find(a=>a.id===r.areaId),g.targetLanguage))};
  return phase==="base"?{...p,...link,...fluency}:{...p,interventionId,...link,...fluency};
 }
 fail(r.kind==="run","Operación inválida.");
 const observations=state.observations.map(e=>({id:e.id,...e.payload}));
 fail(observations.length<=100,"El alcance supera las 100 observaciones; requiere partición explícita, no cálculo parcial.");
 for(const o of observations){const s=state.sources.find(x=>x.id===o.sourceId);fail(s&&s.sha256===o.sourceSha256&&s.sessionId===o.sessionId&&o.endMs<=s.durationMs,"La fuente de una observación ya no está acreditada.");}
 const interventions=activeInterventions.map(e=>({id:e.id,...e.payload}));
 const input={goal:{id:g.id,version:g.version,approved:true,targetLanguage:g.targetLanguage},rubric:{id:rb.id,version:rb.payload.version,goalId:g.id,goalVersion:g.version,scale:rb.payload.scale,areas:rb.payload.areas},sources:state.sources.map(s=>({id:s.id,sessionId:s.sessionId,kind:s.kind,sha256:s.sha256,durationMs:s.durationMs})).sort((a,b)=>a.id.localeCompare(b.id)),observations,interventions,cut:Math.max(0,...observations.map(o=>o.order),...interventions.map(i=>i.order)),parameters:{...REFERENCE}};
 const result=evaluate(input);
 return{status:"candidate-teacher-review-required",engine:VERSION,input,inputSha256:digest(input),result,resultSha256:digest(result),limitations:["Only verified historical and registered practice originals; unsupported practice formats remain outside scoring.","Transfer and retention require reviewed comparable independent productions; practice dates are teacher-attested, not inferred from upload.","Reviewed opportunities do not establish sufficient coverage for a complete learning plan.","Never visible to the student or automatically published."]};
}
export function replayD02(payload){
 fail((payload?.engine===VERSION||payload?.engine===VERSION_V1)&&payload.status==="candidate-teacher-review-required"&&digest(payload.input)===payload.inputSha256,"La entrada de la corrida no coincide.");
 const result=(payload.engine===VERSION_V1?evaluateV1:evaluate)(payload.input);
 fail(digest(result)===payload.resultSha256&&digest(payload.result)===payload.resultSha256,"La reproducción de la corrida no coincide.");
 return result;
}
