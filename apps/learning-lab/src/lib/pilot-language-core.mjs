// Private linguistic evidence. No model call, scoring or student publication occurs here.
import {createHash} from "node:crypto";
import {partitionReviewedSegments} from "./pilot-language-blocks.mjs";
export class LanguageInvalid extends Error{}
export class LanguageConflict extends Error{}
const fail=(x,m)=>{if(!x)throw new LanguageInvalid(m);};
const conflict=(x,m)=>{if(!x)throw new LanguageConflict(m);};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const digest=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{5,200}$/.test(x);
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const hex=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const int=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const str=(x,max,min=1)=>{fail(typeof x==="string"&&x.trim().length>=min&&x.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(x),"Texto lingüístico fuera de límites.");return x;};
const ref=(x,nullable=false)=>{fail((nullable&&x===null)||id(x),"Referencia lingüística inválida.");return x;};
const choice=(x,options)=>{fail(options.includes(x),"Operación lingüística inválida.");return x;};
// The initial contract also describes unversioned legacy reservations. Never
// reinterpret a historical attempt as a newer algorithm or overwrite its input.
export const LANGUAGE_CONTRACTS=Object.freeze({
 "whisper-timed-autodetect-v1":Object.freeze({operation:"transcribe",model:"whisper-large-v3"}),
 "reviewed-text-block-v1":Object.freeze({operation:"analyze",model:"openai/gpt-oss-120b"})
});
export const LEGACY_LANGUAGE_VERSIONS=Object.freeze({transcribe:"whisper-timed-autodetect-v1",analyze:"reviewed-text-block-v1"});
export const LANGUAGE_VERSIONS=Object.freeze({...LEGACY_LANGUAGE_VERSIONS});
export const LANGUAGE_MODELS=Object.freeze({transcribe:LANGUAGE_CONTRACTS[LANGUAGE_VERSIONS.transcribe].model,analyze:LANGUAGE_CONTRACTS[LANGUAGE_VERSIONS.analyze].model});
const versionOf=a=>a.algorithmVersion??LEGACY_LANGUAGE_VERSIONS[a.operation];
function contractFor(a){const version=versionOf(a),contract=LANGUAGE_CONTRACTS[version];fail(contract&&contract.operation===a.operation&&a.model===contract.model,"Contrato lingüístico no reconocido.");return contract;}
const versionFields=a=>a.algorithmVersion===undefined?{}:{algorithmVersion:a.algorithmVersion};
function fingerprint(a){
 return digest({algorithmVersion:a.algorithmVersion,operation:a.operation,model:a.model,source:a.source,...(a.operation==="analyze"?{reviewId:a.reviewId,reviewSha256:a.reviewSha256,rubricId:a.rubricId,criteria:a.criteria,objectives:a.objectives,block:a.block}:{})});
}
function verifyContract(a){contractFor(a);if(a.algorithmVersion!==undefined)fail(a.inputSha256===fingerprint(a),"Huella de entrada lingüística no acreditada.");else fail(a.inputSha256===undefined,"Huella lingüística sin contrato acreditado.");}
const formats={"audio/mpeg":"mp3","audio/mp4":"m4a","audio/x-m4a":"m4a","audio/wav":"wav","audio/x-wav":"wav","audio/webm":"webm","audio/ogg":"ogg"};
export function audioExtension(mime){return formats[mime]??null;}
export function normalizeLanguage(v,base){
 if(v.kind==="language-request"){
  fail(v.externalProcessing===true,"Se requiere autorización explícita de los participantes para este procesamiento externo.");
  const operation=choice(v.operation,["transcribe","analyze"]),reviewId=ref(v.reviewId??null,true),rubricId=ref(v.rubricId??null,true),supersedes=ref(v.supersedes??null,true);
  fail(operation==="transcribe"?reviewId===null&&rubricId===null:reviewId!==null&&rubricId!==null,"La revisión y rúbrica deben corresponder a la operación.");
  fail(supersedes===null||v.retryConfirmed===true,"Confirma expresamente un nuevo intento; el anterior pudo haber sido enviado.");
  // Legacy candidate records without a block remain replayable, but new analyses must select an exact block.
  const normalized={...base,operation,sourceId:ref(v.sourceId),reviewId,rubricId,authorizationReference:str(v.authorizationReference,400,3).trim(),externalProcessing:true,supersedes,retryConfirmed:supersedes!==null};
  if(v.blockIndex===undefined)return normalized;
  fail(operation==="analyze"&&int(v.blockIndex,0,1599),"Índice de bloque inválido.");
  return{...normalized,blockIndex:v.blockIndex};
 }
 if(v.kind==="language-result")return{...base,attemptId:ref(v.attemptId)};
 if(v.kind==="language-review"){
  fail(v.reviewed===true,"Confirma la revisión docente de la evidencia.");
  const common={...base,operation:choice(v.operation,["transcribe","analyze"]),resultId:ref(v.resultId),baseId:ref(v.baseId??null,true),reviewed:true};
  if(common.operation==="transcribe"){
   fail(Array.isArray(v.assignments)&&v.assignments.length<=1600,"Atribución de segmentos inválida.");
   const assignments=v.assignments.map(x=>({segmentId:ref(x.segmentId),speaker:choice(x.speaker,["student","teacher","unknown"]),text:str(x.text,2000)}));
   fail(new Set(assignments.map(x=>x.segmentId)).size===assignments.length&&assignments.reduce((n,x)=>n+x.text.length,0)<=180000,"Segmentos duplicados o demasiado extensos.");
   return{...common,assignments};
  }
  const ids=(list,max)=>{fail(Array.isArray(list)&&list.length<=max&&list.every(x=>id(x))&&new Set(list).size===list.length,"Selección de hallazgos o ejercicios inválida.");return list;};
  return{...common,acceptedFindings:ids(v.acceptedFindings,200),acceptedLessons:ids(v.acceptedLessons,20),teacherNote:str(v.teacherNote,1500).trim()};
 }
 throw new LanguageInvalid("Operación lingüística no permitida.");
}
function sourceIdentity(s){
 fail(s&&id(s.id)&&id(s.sessionId)&&hex(s.sha256)&&int(s.durationMs,1,86400000)&&int(s.sizeBytes,1,25*1024*1024)&&["formal-original","practice-original"].includes(s.kind)&&audioExtension(s.mimeType),"Original verificado o formato no disponible.");
 return{id:s.id,sessionId:s.sessionId,sha256:s.sha256,durationMs:s.durationMs,sizeBytes:s.sizeBytes,mimeType:s.mimeType,kind:s.kind};
}
const resultFor=(events,attemptId)=>events.find(x=>x.request.kind==="language-result"&&x.request.attemptId===attemptId);
const reviewFor=(events,resultId)=>events.filter(x=>x.request.kind==="language-review"&&x.request.resultId===resultId).at(-1);
export const attemptFor=(events,r,version=LANGUAGE_VERSIONS[r.operation])=>events.filter(x=>x.request.kind==="language-request"&&x.request.operation===r.operation&&x.request.sourceId===r.sourceId&&x.request.reviewId===r.reviewId&&x.request.rubricId===r.rubricId&&(x.request.blockIndex??null)===(r.blockIndex??null)&&versionOf(x.payload)===version).at(-1);
function reviewedInput(events,reviewId,source){
 const review=events.find(x=>x.id===reviewId&&x.request.kind==="language-review"&&x.request.operation==="transcribe");
 fail(review&&review.payload.source.sha256===source.sha256&&review.payload.source.id===source.id&&reviewFor(events,review.request.resultId)?.id===review.id,"Selecciona la revisión de transcripción vigente del original.");
 fail(review.payload.segments.some(s=>s.speaker==="student"),"No hay texto atribuido al estudiante mediante revisión docente.");
 return review;
}
export function buildLanguageResult(attempt,raw,events){
 const a=attempt.payload,source=a.source;verifyContract(a);
 if(a.operation==="transcribe"){
  fail(raw&&typeof raw.text==="string"&&Array.isArray(raw.segments)&&raw.segments.length<=1600,"Whisper no devolvió segmentos temporizados válidos.");
  const transcriptText=str(raw.text,180000,0);
  const segments=raw.segments.map((s,i)=>{
   fail(typeof s.start==="number"&&typeof s.end==="number"&&Number.isFinite(s.start)&&Number.isFinite(s.end)&&s.start>=0&&s.end>s.start,"Marca temporal de Whisper inválida.");
   const startMs=Math.round(s.start*1000),endMs=Math.round(s.end*1000);
   fail(int(startMs,0,source.durationMs-1)&&int(endMs,startMs+1,source.durationMs),"Segmento fuera del original acreditado.");
   return{id:"segment-"+String(i+1),startMs,endMs,text:str(s.text,2000),speaker:"unknown"};
  });
  fail(segments.every((s,i)=>i===0||s.startMs>=segments[i-1].startMs)&&segments.reduce((n,s)=>n+s.text.length,0)<=180000,"Cronología o volumen de transcripción no acreditado.");
  fail((segments.length>0)===(transcriptText.trim().length>0),"No se fabrica una transcripción sin segmentos, ni segmentos sin texto.");
  return{status:"completed",operation:a.operation,attemptId:attempt.id,source,model:a.model,...versionFields(a),language:raw.language==null?null:str(raw.language,80),transcriptText,segments};
 }
 const review=reviewedInput(events,a.reviewId,source);
 fail(digest(review.payload)===a.reviewSha256&&raw&&Array.isArray(raw.findings)&&raw.findings.length<=200&&Array.isArray(raw.lesson_recommendations)&&raw.lesson_recommendations.length<=20,"Respuesta de análisis no acreditada.");
 const student=new Map(review.payload.segments.filter(s=>s.speaker==="student"&&(!a.block||a.block.segmentIds.includes(s.id))).map(s=>[s.id,s]));
 const criteria=new Set(a.criteria.map(c=>c.id));
 const findings=raw.findings.map((f,i)=>{
  const s=student.get(f.segment_id);
  fail(s&&criteria.has(f.criterion_id)&&typeof f.timestamp==="number"&&Number.isFinite(f.timestamp),"Hallazgo sin hablante estudiante, criterio o tiempo acreditado.");
  const observed=str(f.observed,2000),timeMs=Math.round(f.timestamp*1000);
  fail(s.text.includes(observed)&&int(timeMs,s.startMs,s.endMs),"El hallazgo no coincide literalmente con su evidencia revisada.");
  return{id:"finding-"+String(i+1),criterionId:f.criterion_id,segmentId:s.id,observed,suggested:str(f.suggested,1000,0),explanation:str(f.explanation,2000),timeMs};
 });
 const lessons=raw.lesson_recommendations.map((l,i)=>{
  fail(Array.isArray(l.criterion_ids)&&l.criterion_ids.length>=1&&l.criterion_ids.length<=12&&l.criterion_ids.every(x=>criteria.has(x)),"Ejercicio sin criterio vigente.");
  return{id:"lesson-"+String(i+1),title:str(l.title,120),description:str(l.description,1500),criterionIds:[...new Set(l.criterion_ids)],successMeasure:str(l.success_measure,500)};
 });
 fail(findings.reduce((n,f)=>n+f.observed.length+f.suggested.length+f.explanation.length,0)<=200000,"Análisis demasiado extenso para el expediente.");
 return{status:"completed",operation:a.operation,attemptId:attempt.id,source,model:a.model,...versionFields(a),reviewId:a.reviewId,reviewSha256:a.reviewSha256,rubricId:a.rubricId,summary:str(raw.summary,3000),findings,lessons,...(a.block?{block:a.block}:{})};
}
function projectReview(r,result){
 const p=result?.payload;
 fail(p?.status==="completed"&&p.operation===r.operation,"No existe resultado lingüístico recuperado para revisión.");
 if(r.operation==="transcribe"){
  fail(r.assignments.length===p.segments.length,"Revisa todos los segmentos, incluidos los no atribuibles.");
  const byId=new Map(r.assignments.map(x=>[x.segmentId,x]));
  const segments=p.segments.map(s=>{const x=byId.get(s.id);fail(x,"Falta revisar un segmento.");return{...s,text:x.text,speaker:x.speaker};});
  return{status:"teacher-reviewed",operation:r.operation,resultId:result.id,source:p.source,segments};
 }
 const selected=(list,ids)=>ids.map(k=>{const x=list.find(v=>v.id===k);fail(x,"Hallazgo o ejercicio no pertenece a este resultado.");return x;});
 return{status:"teacher-reviewed",operation:r.operation,resultId:result.id,source:p.source,reviewId:p.reviewId,rubricId:p.rubricId,findings:selected(p.findings,r.acceptedFindings),lessons:selected(p.lessons,r.acceptedLessons),teacherNote:r.teacherNote};
}
export function prepareLanguage(r,state,context=null){
 const events=state.language??[];
 if(r.kind==="language-request"){
  fail(context&&uuid(context.claim),"La operación externa exige una reserva exclusiva del servidor.");
  const source=sourceIdentity(state.sources.find(x=>x.id===r.sourceId));
  const last=attemptFor(events,r);
  conflict(r.supersedes===(last?.id??null),"El intento lingüístico cambió; actualiza.");
  if(last)fail(resultFor(events,last.id)?.payload.status!=="completed","Ya existe un resultado recuperado para este original y revisión; no se reenvía.");
  let analysis={};
  if(r.operation==="analyze"){
   const review=reviewedInput(events,r.reviewId,source),rubric=state.rubric;
   fail(rubric&&rubric.id===r.rubricId,"Selecciona una rúbrica vigente.");
   const blocks=partitionReviewedSegments(review.payload.segments),block=blocks[r.blockIndex];
   fail(block,"Selecciona un bloque exacto de la transcripción revisada.");
   analysis={reviewId:review.id,reviewSha256:digest(review.payload),rubricId:rubric.id,criteria:rubric.payload.areas.filter(a=>a.taxonomy!=="pronunciation").map(a=>({id:a.id,criterion:a.criterion,approvedCriterion:a.approvedCriterion??a.criterion})),objectives:state.goal.objectives.map(o=>o.original),block};
   fail(analysis.criteria.length>0,"Los criterios acústicos requieren revisión del audio, no análisis textual.");
  }
  const reserved={status:"reserved",operation:r.operation,source,claim:context.claim,model:LANGUAGE_MODELS[r.operation],authorizationReference:r.authorizationReference,...analysis,algorithmVersion:LANGUAGE_VERSIONS[r.operation]};
  return{...reserved,inputSha256:fingerprint(reserved)};
 }
 if(r.kind==="language-result"){
  const a=events.find(x=>x.id===r.attemptId&&x.request.kind==="language-request");
  fail(a&&context&&a.payload.claim===context.claim,"Resultado externo sin reserva acreditada.");
  conflict(!resultFor(events,a.id)&&attemptFor(events,a.request,versionOf(a.payload))?.id===a.id,"Intento ya completado o sustituido.");
  if(context.error)return{status:"failed",operation:a.payload.operation,attemptId:a.id,source:a.payload.source,model:a.payload.model,...versionFields(a.payload),code:choice(context.error,["provider-failed","invalid-output","source-changed"])};
  fail(eq(sourceIdentity(state.sources.find(x=>x.id===a.payload.source.id)),a.payload.source),"El original cambió; no se incorpora el resultado.");
  if(a.request.operation==="analyze")fail(state.rubric?.id===a.request.rubricId,"La rúbrica cambió durante el procesamiento.");
  return buildLanguageResult(a,context.raw,events);
 }
 const result=events.find(x=>x.id===r.resultId&&x.request.kind==="language-result");
 const last=reviewFor(events,r.resultId);
 conflict(r.baseId===(last?.id??null),"La revisión lingüística cambió; actualiza.");
 fail(result&&eq(sourceIdentity(state.sources.find(x=>x.id===result.payload.source.id)),result.payload.source),"La evidencia original ya no está acreditada.");
 if(r.operation==="analyze")fail(state.rubric?.id===result.payload.rubricId&&reviewedInput(events,result.payload.reviewId,result.payload.source),"Análisis basado en revisión o rúbrica no vigente.");
 return projectReview(r,result);
}
export function resolveLanguageEvents(chain,goalId){
 const verified=[],all=chain.filter(e=>["language-request","language-result","language-review"].includes(e.request.kind));
 for(const e of all){
  const r=e.request,p=e.payload;
  if(r.kind==="language-request"){
   fail(p.status==="reserved"&&p.operation===r.operation&&uuid(p.claim)&&p.authorizationReference===r.authorizationReference&&sourceIdentity(p.source).id===r.sourceId,"Reserva lingüística inválida.");verifyContract(p);
   if(r.operation==="analyze"){const v=reviewedInput(verified,r.reviewId,p.source);fail(p.reviewId===r.reviewId&&p.reviewSha256===digest(v.payload)&&p.rubricId===r.rubricId,"Reserva de análisis no coincide con su revisión.");
    if(r.blockIndex!==undefined)fail(eq(p.block,partitionReviewedSegments(v.payload.segments)[r.blockIndex]),"Cobertura de bloque no coincide con la revisión.");
    else fail(!p.block,"Bloque sin índice acreditado.");
   }
   const last=attemptFor(verified.filter(x=>x.request.goalId===r.goalId),r,versionOf(p));
   conflict(r.supersedes===(last?.id??null)&&(!last||resultFor(verified,last.id)?.payload.status!=="completed"),"Cadena de intentos incoherente.");
  }else if(r.kind==="language-result"){
   const a=verified.find(x=>x.id===r.attemptId&&x.request.kind==="language-request"&&x.request.goalId===r.goalId);
   fail(a&&p.attemptId===a.id&&p.operation===a.payload.operation&&p.model===a.payload.model&&p.algorithmVersion===a.payload.algorithmVersion&&eq(p.source,a.payload.source)&&["completed","failed"].includes(p.status)&&!resultFor(verified,a.id)&&attemptFor(verified.filter(x=>x.request.goalId===r.goalId),a.request,versionOf(a.payload))?.id===a.id,"Resultado lingüístico sin procedencia.");
   if(p.status==="completed"){
    // Replay the canonical normalized provider output, without making a network request.
    const raw=p.operation==="transcribe"?{text:p.transcriptText,language:p.language,segments:p.segments.map(s=>({start:s.startMs/1000,end:s.endMs/1000,text:s.text}))}:{summary:p.summary,findings:p.findings.map(f=>({criterion_id:f.criterionId,segment_id:f.segmentId,observed:f.observed,suggested:f.suggested,explanation:f.explanation,timestamp:f.timeMs/1000})),lesson_recommendations:p.lessons.map(l=>({title:l.title,description:l.description,criterion_ids:l.criterionIds,success_measure:l.successMeasure}))};
    fail(eq(p,buildLanguageResult(a,raw,verified)),"Resultado lingüístico no reproducible.");
   }else fail(["provider-failed","invalid-output","source-changed"].includes(p.code),"Estado de fallo desconocido.");
  }else{
   const result=verified.find(x=>x.id===r.resultId&&x.request.kind==="language-result"&&x.request.goalId===r.goalId);
   conflict(r.baseId===(reviewFor(verified,r.resultId)?.id??null),"Historial de revisiones incoherente.");
   fail(eq(p,projectReview(r,result)),"Revisión lingüística no reproducible.");
  }
  verified.push(e);
 }
 return verified.filter(e=>e.request.goalId===goalId);
}
