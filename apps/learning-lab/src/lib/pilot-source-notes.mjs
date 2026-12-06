// Free private notes on verified originals. These are not observations, scores,
// AI requests, or published feedback. Corrections and withdrawal preserve the chain.
const id=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{5,200}$/.test(x);
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const whole=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export class NoteInvalid extends Error{}
export class NoteConflict extends Error{}
const fail=(ok,msg)=>{if(!ok)throw new NoteInvalid(msg);};
const conflict=(ok,msg)=>{if(!ok)throw new NoteConflict(msg);};
const sourceProof=s=>({sourceId:s.id,sourceSha256:s.sha256,sessionId:s.sessionId,durationMs:s.durationMs,sourceKind:s.kind});
const interval=(start,end,duration)=>start===null&&end===null||whole(start,0,duration)&&whole(end,1,duration)&&end>start;
const validProof=p=>id(p.sourceId)&&hash(p.sourceSha256)&&id(p.sessionId)&&whole(p.durationMs,1,86400000)&&["formal-original","practice-original"].includes(p.sourceKind);
export function normalizeSourceNote(v,core){
 fail(uuid(v.logicalId)&&(v.baseId===null||id(v.baseId))&&id(v.sourceId)&&["active","withdrawn"].includes(v.status)&&v.reviewed===true,"Anotación privada sin identidad o revisión.");
 fail(interval(v.startMs,v.endMs,86400000),"Intervalo de anotación inválido.");
 fail(typeof v.text==="string"&&v.text.trim().length>=1&&v.text.trim().length<=2000&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v.text),"Texto de anotación inválido.");
 return{...core,logicalId:v.logicalId.toLowerCase(),baseId:v.baseId,sourceId:v.sourceId,startMs:v.startMs,endMs:v.endMs,status:v.status,text:v.text.trim(),reviewed:true};
}
function project(r,proof){
 return{logicalId:r.logicalId,baseId:r.baseId,goalId:r.goalId,...proof,startMs:r.startMs,endMs:r.endMs,status:r.status,text:r.text,reviewedBy:"owner",scope:"private-note-not-scored"};
}
function validRevision(r,prior){
 conflict(r.baseId===(prior?.id??null),"La anotación cambió; recupera la revisión vigente.");
 fail(!prior||prior.payload.status==="active"&&prior.payload.sourceId===r.sourceId,"La anotación retirada o vinculada a otro original no se reescribe.");
 if(r.status==="withdrawn")fail(prior&&r.startMs===prior.payload.startMs&&r.endMs===prior.payload.endMs,"Retira la anotación existente sin cambiar su intervalo.");
}
export function prepareSourceNote(r,state){
 conflict(r.goalId===(state.goal?.id??null),"El contexto de objetivo cambió.");
 const prior=(state.sourceNotes??[]).find(e=>e.request.logicalId===r.logicalId);
 validRevision(r,prior);
 let proof;
 if(r.status==="withdrawn"){
  const p=prior.payload;proof={sourceId:p.sourceId,sourceSha256:p.sourceSha256,sessionId:p.sessionId,durationMs:p.durationMs,sourceKind:p.sourceKind};
 }else{
  const s=state.sources.find(x=>x.id===r.sourceId);
  fail(s,"Selecciona un original acreditado, no un derivado.");
  proof=sourceProof(s);fail(validProof(proof),"Identidad del original no acreditada.");
  if(prior)fail(prior.payload.sourceSha256===proof.sourceSha256&&prior.payload.sessionId===proof.sessionId&&prior.payload.durationMs===proof.durationMs&&prior.payload.sourceKind===proof.sourceKind,"La identidad del original cambió.");
 }
 fail(validProof(proof)&&interval(r.startMs,r.endMs,proof.durationMs),"La anotación excede el original acreditado.");
 return project(r,proof);
}
export function resolveSourceNotes(chain,sources){
 const latest=new Map(),history=[];
 for(const e of chain){
  if(e.request.kind!=="source-note")continue;
  const r=e.request,p=e.payload,prior=latest.get(r.logicalId);
  validRevision(r,prior);
  const proof={sourceId:p.sourceId,sourceSha256:p.sourceSha256,sessionId:p.sessionId,durationMs:p.durationMs,sourceKind:p.sourceKind};
  fail(proof.sourceId===r.sourceId&&validProof(proof)&&interval(r.startMs,r.endMs,proof.durationMs)&&same(p,project(r,proof)),"Procedencia de anotación privada incoherente.");
  if(prior)fail(["sourceId","sourceSha256","sessionId","durationMs","sourceKind"].every(k=>prior.payload[k]===p[k]),"Una revisión no cambia la identidad del original.");
  const sourceAvailable=sources.some(s=>same(sourceProof(s),proof));
  const event={id:e.id,createdAt:e.createdAt,request:r,payload:p,sourceAvailable};
  latest.set(r.logicalId,event);history.push(event);
 }
 return{sourceNotes:[...latest.values()],sourceNoteHistory:history};
}
