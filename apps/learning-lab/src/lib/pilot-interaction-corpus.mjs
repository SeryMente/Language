// LAN-43/44. Preserve the original immutable exchange. A student's message
// is not automatically a production, and text is never an oral measurement.
export class InteractionInvalid extends Error {}
export class InteractionConflict extends Error {}
const fail=(ok,msg)=>{if(!ok)throw new InteractionInvalid(msg);};
const conflict=(ok,msg)=>{if(!ok)throw new InteractionConflict(msg);};
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{5,200}$/.test(x);
const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const fields=["text","word","context","note"];
export const INTERACTION_DISPOSITIONS={production:"Producción del estudiante",administrative:"Contenido administrativo",reference:"Referencia o cita ajena",insufficient:"Evidencia insuficiente"};
const key=(sourceId,field)=>JSON.stringify([sourceId,field]);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const dateOK=x=>x===null||typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
function boundary(s,i){return i===0||i===s.length||!(/[\uD800-\uDBFF]/.test(s[i-1])&&/[\uDC00-\uDFFF]/.test(s[i]));}
function rangeOK(r,length){
 return r.disposition==="production"?integer(r.start,0,length)&&integer(r.end,1,length)&&r.start<r.end:r.start===null&&r.end===null;
}
function proofOf(c){return{sourceKind:c.sourceKind,ingestedAt:c.ingestedAt,sampleId:c.sampleId,length:c.text.length};}
function proofOK(p){return ["message","word","plan-decision"].includes(p.sourceKind)&&typeof p.ingestedAt==="string"&&Number.isFinite(Date.parse(p.ingestedAt))&&(p.sampleId===null||id(p.sampleId))&&integer(p.length,1,2000);}
function validField(kind,field){return kind==="message"&&field==="text"||kind==="word"&&["word","context"].includes(field)||kind==="plan-decision"&&field==="note";}
function project(r,proof){return{sourceId:r.sourceId,field:r.field,sourceSha256:r.sourceSha256,...proof,disposition:r.disposition,start:r.start,end:r.end,occurredDate:r.occurredDate,reviewedBy:"owner",scope:"private-written-interaction-not-scored"};}
function matchText(r,c){return rangeOK(r,c.text.length)&&(r.disposition!=="production"||boundary(c.text,r.start)&&boundary(c.text,r.end)&&c.text.slice(r.start,r.end).trim().length>0);}
export function normalizeInteractionReview(v,core){
 fail(id(v.sourceId)&&fields.includes(v.field)&&hash(v.sourceSha256)&&(v.baseId===null||id(v.baseId))&&Object.hasOwn(INTERACTION_DISPOSITIONS,v.disposition)&&v.reviewed===true&&dateOK(v.occurredDate),"Revisión de interacción inválida.");
 fail(rangeOK(v,2000)&&typeof v.reason==="string"&&v.reason.trim().length>=3&&v.reason.trim().length<=800&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v.reason),"Fragmento o fundamento inválido.");
 return{...core,sourceId:v.sourceId,field:v.field,sourceSha256:v.sourceSha256,baseId:v.baseId,disposition:v.disposition,start:v.start,end:v.end,occurredDate:v.occurredDate,reason:v.reason.trim(),reviewed:true};
}
export function interactionCandidates(records){
 fail(Array.isArray(records),"Fuentes de interacción inválidas.");
 const candidates=[],excluded=[],ids=new Set(),students=new Set();
 for(const r of records){
  const e=r.event;
  fail(r.stream==="exchange"&&e&&id(e.id)&&hash(r.recordSha256)&&typeof e.studentId==="string"&&Number.isFinite(Date.parse(e.createdAt))&&!ids.has(e.id),"Registro de interacción no acreditado o duplicado.");
  ids.add(e.id);students.add(e.studentId);
  const parts=e.kind==="message"&&e.sender==="student"?[["text",e.text]]:e.kind==="word"?[["word",e.word],["context",e.context]]:e.kind==="plan-decision"?[["note",e.note]]:[];
  if(parts.length){for(const [field,text] of parts){
    fail(typeof text==="string"&&text.length<=2000,"Texto de interacción inválido.");
    if(!text.trim()){excluded.push({sourceId:e.id,field,sourceSha256:r.recordSha256,sourceKind:e.kind,ingestedAt:e.createdAt,reason:"empty"});continue;}
    candidates.push({sourceId:e.id,field,sourceSha256:r.recordSha256,sourceKind:e.kind,ingestedAt:e.createdAt,sampleId:e.sampleId??null,text});
   }}else{
    fail(["message","feedback","history-feedback","vocabulary-entry","read-receipt"].includes(e.kind),"Tipo de interacción desconocido.");
    excluded.push({sourceId:e.id,field:null,sourceSha256:r.recordSha256,sourceKind:e.kind,ingestedAt:e.createdAt,reason:e.kind==="read-receipt"?"system-receipt":"teacher-reference"});
   }
 }
 fail(students.size<=1,"Interacciones de más de un expediente.");
 candidates.sort((a,b)=>a.ingestedAt.localeCompare(b.ingestedAt)||a.sourceId.localeCompare(b.sourceId)||a.field.localeCompare(b.field));
 return{candidates,excluded};
}
export function resolveInteractionCorpus(chain,records){
 const {candidates,excluded}=interactionCandidates(records),byKey=new Map(candidates.map(c=>[key(c.sourceId,c.field),c])),latest=new Map(),history=[];
 for(const e of chain){
  if(e.request.kind!=="interaction-review")continue;
  const r=e.request,p=e.payload,k=key(r.sourceId,r.field),prior=latest.get(k);
  conflict(r.baseId===(prior?.id??null),"Revisión de interacción bifurcada.");
  const proof={sourceKind:p.sourceKind,ingestedAt:p.ingestedAt,sampleId:p.sampleId,length:p.length};
  fail(proofOK(proof)&&validField(proof.sourceKind,r.field)&&rangeOK(r,proof.length)&&same(p,project(r,proof))&&e.actor==="owner","Procedencia de revisión de interacción incoherente.");
  if(prior)fail(prior.payload.sourceSha256===r.sourceSha256&&same(proof,{sourceKind:prior.payload.sourceKind,ingestedAt:prior.payload.ingestedAt,sampleId:prior.payload.sampleId,length:prior.payload.length}),"Una revisión no cambia el original.");
  const c=byKey.get(k),available=!!c&&c.sourceSha256===r.sourceSha256&&same(proofOf(c),proof)&&matchText(r,c);
  const row={id:e.id,createdAt:e.createdAt,request:r,payload:p,available};
  latest.set(k,row);history.push(row);
 }
 const rows=candidates.map(c=>{
  const review=latest.get(key(c.sourceId,c.field))??null;
  const status=review?review.available?review.payload.disposition:"source-conflict":"pending";
  return{...c,review,status,excerpt:status==="production"?c.text.slice(review.payload.start,review.payload.end):null};
 });
 const missing=[...latest.values()].filter(e=>!e.available).map(e=>({sourceId:e.request.sourceId,field:e.request.field,reviewId:e.id,reason:"Original no coincide; revisión no utilizable."}));
 return{rows,excluded,history,missing,accepted:rows.filter(c=>c.status==="production").map(c=>({sourceId:c.sourceId,field:c.field,sourceSha256:c.sourceSha256,reviewId:c.review.id,sampleId:c.sampleId,modality:"written",occurredDate:c.review.payload.occurredDate,ingestedAt:c.ingestedAt,start:c.review.payload.start,end:c.review.payload.end,text:c.excerpt,scope:"reviewed-production-not-scored"}))};
}
export function prepareInteractionReview(r,state){
 conflict(r.goalId===(state.goal?.id??null),"El contexto de objetivo cambió.");
 const row=state.interactionCorpus?.rows.find(c=>c.sourceId===r.sourceId&&c.field===r.field);
 fail(row&&row.sourceSha256===r.sourceSha256&&matchText(r,row),"Fragmento u original de interacción no acreditado.");
 conflict(r.baseId===(row.review?.id??null)&&row.status!=="source-conflict","Revisión de interacción obsoleta o fuente modificada.");
 return project(r,proofOf(row));
}
