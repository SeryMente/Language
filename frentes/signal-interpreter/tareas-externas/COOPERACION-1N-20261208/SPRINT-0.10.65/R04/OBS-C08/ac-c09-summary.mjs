// Projection of the exact AC C09-R02 already measured fields. No new clock
// calls, raw IDs, auth decisions or IPC. Each producer supplies the independent
// C07 diagnostic identity. Never reconstruct timestamps not actually measured.
const SCHEMA="si-obs-ac-c09-summary/v1";
const num=x=>typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=Number.MAX_SAFE_INTEGER?x:null;
const count=x=>Number.isSafeInteger(x)&&x>=0&&x<=100000?x:null;
const enumOf=(x,a)=>x==null?null:a.includes(x)?x:"UNKNOWN";
const fields=(x,a,fn=num)=>Object.fromEntries(a.map(k=>[k,fn(x?.[k])]));
const OUT=["OK","NO_RESULT","authorization-ipc-timeout","authorization-ipc-quarantined","authorization-message-failed","authorization-document-revalidation-failed","authorization-revoked-or-expired","authorization-startup-unavailable","authorization-verification-timeout","authorization-verification-unavailable","authorization-dependency-quarantined","authorization-busy","authorization-lease-active","authorization-generation-mismatch","sender-not-authorized","presence-disarmed","stale-or-used","route-changed","disabled-or-lab","modality-not-eligible","request-id-required"];
const PROOF=["RETURNED","API_ERROR","VERIFIED","DEPENDENCY_QUARANTINED","BUDGET_EXHAUSTED","DEADLINE_EXCEEDED","CLOCK_REGRESSED","TAB_UNVERIFIED","DOCUMENT_UNVERIFIED","SCRIPTING_UNAVAILABLE","SCRIPT_ERROR","DOCUMENT_RESULT_COUNT","DOCUMENT_FRAME_MISMATCH","DOCUMENT_ID_MISMATCH","DOCUMENT_ROUTE_MISMATCH","PROOF_INVALIDATED"];
const CLIENT_KEYS=["startedMonoMs","budgetMs","deadlineMonoMs","sendReturnedMonoMs","timerFiredMonoMs","expiredMonoMs","callbackMonoMs","finishedMonoMs"];
const PHASE_KEYS=["budgetMs","elapsedMs","deadlineScheduledMs","deadlineFiredMs"];
const WORKER_KEYS=["handlerMs","startupMs","responseReadyMs"];
const DEPS=["storage","idle","activeCalls","tab","document"];
function phase(raw,deps){
 if(!raw||typeof raw!=="object")return null;
 const p={...fields(raw,PHASE_KEYS),pendingAtStart:count(raw.pendingAtStart),pendingAtDecision:count(raw.pendingAtDecision),outcome:enumOf(raw.outcome,PROOF),dependencies:{}};
 for(const k of deps){
  const begin=num(raw[k+"StartMs"]),end=num(raw[k+"EndMs"]);
  p.dependencies[k]={startMs:begin,endMs:end,status:enumOf(raw[k+"Status"],PROOF),durationMs:begin!==null&&end!==null&&end>=begin?end-begin:null};
 }
 return p;
}
function client(raw){
 if(!raw||typeof raw!=="object")return null;
 return {...fields(raw,CLIENT_KEYS),pendingAtStart:count(raw.pendingAtStart),outcome:enumOf(raw.outcome,OUT)};
}
function worker(raw){
 if(!raw||typeof raw!=="object")return null;
 return {...fields(raw,WORKER_KEYS),verificationSource:enumOf(raw.verificationSource,["PREPARED","COLD","EXACT","PINNED"]),coldChecks:phase(raw.coldChecks,DEPS),pinnedProof:phase(raw.pinnedProof,["tab","document"])};
}
export function projectC09Summary({source,identity,trace}={}){
 try{
  const x=identity;
  if(!x||typeof x.traceRef!=="string"||!/^[a-f0-9]{32}$/.test(x.traceRef)||!["AUTHORIZE","VALIDATE"].includes(x.hop)||!Number.isSafeInteger(x.ordinal)||x.ordinal<1||x.ordinal>256||!["CLIENT","WORKER"].includes(source))return null;
  const t=source==="CLIENT"?client(trace):worker(trace);if(!t)return null;
  // Relative per-API spans may overlap; preserve null and typed outcome,
  // not a made-up attribution or a sum of concurrent durations.
  return {schema:SCHEMA,source,traceRef:x.traceRef,hop:x.hop,ordinal:x.ordinal,timing:t,quality:"OWNER_REPORTED_NOT_INDEPENDENT_CLOCK_OR_MEDIA"};
 }catch{return null}
}
// Re-project the stored canonical form; reject forged derived durations.
export function reprojectC09Summary(x){
 try{
  if(!x||x.schema!==SCHEMA||x.quality!=="OWNER_REPORTED_NOT_INDEPENDENT_CLOCK_OR_MEDIA")return null;
  let raw=x.timing;if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
  if(x.source==="WORKER"){
   const p=(v,deps)=>{if(!v)return null;const r={...v};for(const k of deps){const z=v.dependencies?.[k];r[k+"StartMs"]=z?.startMs;r[k+"EndMs"]=z?.endMs;r[k+"Status"]=z?.status;}return r;};
   raw={...raw,coldChecks:p(raw?.coldChecks,DEPS),pinnedProof:p(raw?.pinnedProof,["tab","document"])};
  }
  return projectC09Summary({source:x.source,identity:x,trace:raw});
 }catch{return null}
}
