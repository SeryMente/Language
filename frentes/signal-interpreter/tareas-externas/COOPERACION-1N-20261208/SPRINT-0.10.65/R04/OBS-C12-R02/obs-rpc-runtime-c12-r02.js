// Generated from pinned OBS C07/C11 modules; classic isolated extension context only.
(function(global){"use strict";
try {
// OBS C11: existing private context is never overwritten. The consumer must
// verify its own pinned build ID. Duplicate or incompatible loads do not throw.
if(Object.getOwnPropertyDescriptor(global,"SignalObsRpcRuntime")!==undefined)return;
const j=(function(){// OBS C07: bounded, passive latency witness. No timer, message, storage,
// media, DOM, authority or external dependency. Private hooks only.
const SCHEMA="si-obs-rpc-journal/v1";
const SOURCES=["CLIENT","WORKER"];
const HOPS=["AUTHORIZE","VALIDATE"];
const STAGES={
 CLIENT:["BEGIN","SEND","TIMER_ARMED","TIMER_FIRED","RAW_CALLBACK","DEADLINE_CHECK","RESOLVED","CANCEL_REQUEST","DIALOG_REMOVED","CLICK_INVOKED"],
 WORKER:["RECEIVE","STARTUP_BEGIN","STARTUP_END","HANDLER_ENTER","INNER_STARTUP_BEGIN","INNER_STARTUP_END","CHECKS_BEGIN","CHECKS_END","ROUTE_BEGIN","ROUTE_END","RESPONSE_READY","RESPONSE_SENT","RESPONSE_ERROR"]
};
const OUTCOMES=["OK","DENIED","TIMEOUT","FAILED","LATE","CANCELLED","EXACT","RECOVERED","UNAVAILABLE","UNKNOWN"];
const MAX=Number.MAX_SAFE_INTEGER;
const ref=x=>typeof x==="string"&&/^[a-f0-9]{32}$/.test(x);
const num=(x,a=0,b=MAX)=>typeof x==="number"&&Number.isFinite(x)&&x>=a&&x<=b;
const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
function key(x){return x.traceRef+":"+x.hop+":"+x.ordinal}
function cleanIdentity(x){
 if(!x||!ref(x.traceRef)||!HOPS.includes(x.hop)||!int(x.ordinal,1,256))return null;
 return {traceRef:x.traceRef,hop:x.hop,ordinal:x.ordinal};
}
function row(source,x){
 const ident=cleanIdentity(x);
 if(!ident||!STAGES[source]?.includes(x.stage)||!int(x.seq,1,MAX)||!num(x.monoMs)||!OUTCOMES.includes(x.outcome))return null;
 let dueMs=null;
 if(source==="CLIENT"&&["BEGIN","TIMER_ARMED"].includes(x.stage)){
  if(!num(x.dueMs,x.monoMs,x.monoMs+60000))return null;
  dueMs=x.dueMs;
 }else if(x.dueMs!==null)return null;
 return {...ident,seq:x.seq,stage:x.stage,monoMs:x.monoMs,outcome:x.outcome,dueMs};
}
function createRpcJournal({source,epoch,clock,capacity=128}={}){
 if(!SOURCES.includes(source)||!ref(epoch)||typeof clock!=="function"||!int(capacity,16,256))throw Error("invalid journal");
 const ring=new Array(capacity),used=new Set();
 let seq=0,dropped=0,invalid=0,last=-1,broken=false;
 function reject(){invalid=Math.min(MAX,invalid+1);return false}
 function begin(input){
  let ident;try{ident=cleanIdentity(input)}catch{return null}
  if(broken||!ident||used.has(key(ident))||used.size>=256){reject();return null}
  used.add(key(ident));const seen=new Set();
  // Closures cannot modify the authorization response or reactivate a lease.
  return Object.freeze({mark(stage,outcome="UNKNOWN",dueMs=null){
   try{
    if(broken||seq===MAX||seen.has(stage))return reject();
    const t=clock();
    if(!num(t)||t<last){broken=true;return reject()}
    const r=row(source,{...ident,seq:seq+1,stage,monoMs:t,outcome,dueMs});
    if(!r)return reject();
    seen.add(stage);last=t;seq++;
    if(seq>capacity)dropped++;
    ring[(seq-1)%capacity]=r;return true;
   }catch{return reject()}
  }});
 }
 function snapshot(){
  const rows=[];for(let s=Math.max(1,seq-capacity+1);s<=seq;s++)rows.push({...ring[(s-1)%capacity]});
  return {schema:SCHEMA,source,epoch,capacity,sequence:seq,dropped,invalid,clockBroken:broken,rows};
 }
 return Object.freeze({begin,snapshot});
}
// Repeat at the authorized persistence/export boundary. Reject malformed cuts;
// never pass arbitrary reason strings, payload, or original call identity.
function projectRpcJournal(x){
 try{
  if(!x||x.schema!==SCHEMA||!SOURCES.includes(x.source)||!ref(x.epoch)||!int(x.capacity,16,256)||!int(x.sequence,0,MAX)||!int(x.dropped,0,x.sequence)||x.dropped!==Math.max(0,x.sequence-x.capacity)||!int(x.invalid,0,MAX)||typeof x.clockBroken!=="boolean"||!Array.isArray(x.rows)||x.rows.length!==Math.min(x.sequence,x.capacity))return null;
  const rows=[],seen=new Set();let last=-1;
  for(let j=0;j<x.rows.length;j++){
   const r=row(x.source,x.rows[j]);if(!r||r.seq!==x.dropped+j+1||r.monoMs<last||seen.has(key(r)+":"+r.stage))return null;
   seen.add(key(r)+":"+r.stage);last=r.monoMs;rows.push(r);
  }
  return {schema:SCHEMA,source:x.source,epoch:x.epoch,capacity:x.capacity,sequence:x.sequence,dropped:x.dropped,invalid:x.invalid,clockBroken:x.clockBroken,rows};
 }catch{return null}
}
const duration=(a,b)=>a&&b&&b.monoMs>=a.monoMs?b.monoMs-a.monoMs:null;
const cut=(j,id)=>Object.fromEntries(j.rows.filter(r=>key(r)===key(id)).map(r=>[r.stage,r]));
const h=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
function clockMap(c,w,cal,id){
 // Offset = client monotonic minus worker monotonic. Bounds must be
 // independently measured over this exact hop and cover both cuts.
 if(!cal||cal.status!=="INDEPENDENT_CLOCK_BOUNDS"||!h(cal.receiptSha256)||cal.clientEpoch!==c.epoch||cal.workerEpoch!==w.epoch||cal.traceRef!==id.traceRef||cal.hop!==id.hop||cal.ordinal!==id.ordinal||!num(cal.lower,-MAX,MAX)||!num(cal.upper,cal.lower,MAX)||cal.upper-cal.lower>10)return null;
 return cal;
}
function span(a,b,cal,workerFirst){
 if(!a||!b||!cal)return null;
 const d=b.monoMs-a.monoMs;
 let lo=workerFirst?d-cal.upper:d+cal.lower,hi=workerFirst?d-cal.lower:d+cal.upper;
 if(hi<0)return null;
 return {lowerMs:Math.max(0,lo),upperMs:hi};
}
function diagnoseRpc({identity,client,worker,calibration=null}={}){
 const id=cleanIdentity(identity),c=projectRpcJournal(client),w=projectRpcJournal(worker);
 if(!id||!c||c.source!=="CLIENT")return {status:"INDETERMINATE",reason:"CLIENT_OR_IDENTITY_UNVERIFIED"};
 const a=cut(c,id),b=w&&w.source==="WORKER"?cut(w,id):{};
 const sameWorker=!!(w&&w.source==="WORKER"&&b.RECEIVE);
 const timerDue=a.TIMER_ARMED?.dueMs??null,budgetDue=a.BEGIN?.dueMs??null;
 const resolved=a.RESOLVED?.outcome??"UNKNOWN";
 const ms={
  clientRtt:duration(a.SEND,a.RAW_CALLBACK),
  clientResolution:duration(a.BEGIN,a.RESOLVED),
  timerRelativeToScheduledFire:timerDue!==null&&a.TIMER_FIRED?a.TIMER_FIRED.monoMs-timerDue:null,
  callbackRelativeToBudget:budgetDue!==null&&a.RAW_CALLBACK?a.RAW_CALLBACK.monoMs-budgetDue:null,
  deadlineCheckRelativeToBudget:budgetDue!==null&&a.DEADLINE_CHECK?a.DEADLINE_CHECK.monoMs-budgetDue:null,
  workerTotal:sameWorker?duration(b.RECEIVE,b.RESPONSE_READY):null,
  workerStartup:sameWorker?duration(b.STARTUP_BEGIN,b.STARTUP_END):null,
  workerInnerStartup:sameWorker?duration(b.INNER_STARTUP_BEGIN,b.INNER_STARTUP_END):null,
  workerChecks:sameWorker?duration(b.CHECKS_BEGIN,b.CHECKS_END):null,
  workerRouteProof:sameWorker?duration(b.ROUTE_BEGIN,b.ROUTE_END):null,
  workerResponseDispatch:sameWorker?duration(b.RESPONSE_READY,b.RESPONSE_SENT):null
 };
 const cal=sameWorker&&!c.clockBroken&&!w.clockBroken?clockMap(c,w,calibration,id):null;
 const gaps={sendToReceive:span(a.SEND,b.RECEIVE,cal,false),responseSentToCallback:span(b.RESPONSE_SENT,a.RAW_CALLBACK,cal,true)};
 const reasons=[];
 if(c.dropped||c.invalid||c.clockBroken)reasons.push("CLIENT_JOURNAL_LOSS_OR_CLOCK");
 if(!sameWorker)reasons.push("WORKER_RECEIPT_MISSING");
 else if(w.dropped||w.invalid||w.clockBroken)reasons.push("WORKER_JOURNAL_LOSS_OR_CLOCK");
 if(!cal)reasons.push("CROSS_SOURCE_CLOCK_UNBOUND");
 if(!a.RAW_CALLBACK)reasons.push("RAW_CALLBACK_NOT_OBSERVED");
 if(!b.RESPONSE_READY)reasons.push("WORKER_TERMINAL_NOT_OBSERVED");
 if(!a.RESOLVED)reasons.push("CLIENT_RESOLUTION_NOT_OBSERVED");
 // No negative or impossible duration is converted to zero; an absent route
 // span is unknown, not zero unless an explicit exact route mark exists.
 for(const [x,y] of [[a.BEGIN,a.SEND],[a.SEND,a.RAW_CALLBACK],[a.BEGIN,a.RESOLVED],[b.RECEIVE,b.STARTUP_BEGIN],[b.STARTUP_BEGIN,b.STARTUP_END],[b.STARTUP_END,b.HANDLER_ENTER],[b.HANDLER_ENTER,b.RESPONSE_READY],[b.RESPONSE_READY,b.RESPONSE_SENT],[b.CHECKS_BEGIN,b.CHECKS_END],[b.ROUTE_BEGIN,b.ROUTE_END],[b.INNER_STARTUP_BEGIN,b.INNER_STARTUP_END]])if(x&&y&&duration(x,y)===null)reasons.push("STAGE_ORDER_INVALID");
 if(cal&&((a.SEND&&b.RECEIVE&&!gaps.sendToReceive)||(b.RESPONSE_SENT&&a.RAW_CALLBACK&&!gaps.responseSentToCallback)))reasons.push("CLOCK_BOUNDS_INCONSISTENT");
 // Deliberately no automatic root-cause assertion. Local spans can overlap.
 // A timeout is a decision, not proof of where the delay originated.
 return {status:"PARTIAL_EVIDENCE",identity:id,clientEpoch:c.epoch,workerEpoch:sameWorker?w.epoch:null,resolved,lateCallback:ms.callbackRelativeToBudget===null?null:ms.callbackRelativeToBudget>=0,ms,gaps,reasons:[...new Set(reasons)],workerCoverage:sameWorker?"RECEIPT_OBSERVED":"UNKNOWN",hostCoverage:"UNKNOWN",telemetryCoverage:"UNKNOWN",rootCause:"INDETERMINATE"};
}

return Object.freeze({createRpcJournal,projectRpcJournal,diagnoseRpc});
})();
const s=(function(){// Projection of the exact AC C09-R02 already measured fields. No new clock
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
function projectC09Summary({source,identity,trace}={}){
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
function reprojectC09Summary(x){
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

return Object.freeze({projectC09Summary,reprojectC09Summary});
})();
const c=(function(){const {createRpcJournal,projectRpcJournal}=j;const {projectC09Summary,reprojectC09Summary}=s;// OBS C08: bounded source rotation + asynchronous read-back custody for C07.
// No authorization operations, runtime listeners, timers or network. Storage
// functions must be supplied by the single authenticated worker integration.
const SCHEMA="si-obs-rpc-cut/v1",LEDGER="si-obs-rpc-custody/v2";
const MAX_WATERMARKS=64;
const digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("");
const group=x=>x.source+":"+x.processEpoch;
const CAP=256,ADMISSIONS=16,SEGMENTS=4,RETAIN=16,QUEUE=8,MAX=Number.MAX_SAFE_INTEGER;
const hex=x=>typeof x==="string"&&/^[a-f0-9]{32}$/.test(x);
const i=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const epochOf=(p,n)=>p.slice(0,24)+n.toString(16).padStart(8,"0");
const key=x=>x.source+":"+x.processEpoch+":"+x.segment;
const identity=x=>x.traceRef+":"+x.hop+":"+x.ordinal;
const ackFor=x=>({schema:"si-obs-rpc-ack/v1",source:x.source,processEpoch:x.processEpoch,segment:x.segment,epoch:x.journal.epoch,revision:x.revision,sequence:x.journal.sequence,processLoss:x.processLoss,closed:x.closed,readbackVerified:true});
function projectRpcCut(x){
 try{
  if(!x||x.schema!==SCHEMA||!["CLIENT","WORKER"].includes(x.source)||!hex(x.processEpoch)||!i(x.segment,1,0xffffffff)||!i(x.revision,0,MAX)||!i(x.processLoss,0,MAX)||!i(x.admissions,0,ADMISSIONS)||!i(x.open,0,x.admissions)||typeof x.retired!=="boolean"||x.closed!==(x.retired&&x.open===0))return null;
  const j=projectRpcJournal(x.journal);
  if(!j||j.source!==x.source||j.epoch!==epochOf(x.processEpoch,x.segment)||j.capacity!==CAP||j.sequence>x.admissions*(x.source==="CLIENT"?10:13)||j.dropped!==0||new Set(j.rows.map(identity)).size>x.admissions)return null;
  if(!Array.isArray(x.summaries)||x.summaries.length>x.admissions)return null;
  const summaries=[],seen=new Set(),ids=new Set(j.rows.map(identity));
  for(const raw of x.summaries){const r=reprojectC09Summary(raw);if(!r||r.source!==x.source||!ids.has(identity(r))||seen.has(identity(r)))return null;seen.add(identity(r));summaries.push(r);}
  return {schema:SCHEMA,source:x.source,processEpoch:x.processEpoch,segment:x.segment,revision:x.revision,processLoss:x.processLoss,admissions:x.admissions,open:x.open,retired:x.retired,closed:x.closed,journal:j,summaries};
 }catch{return null}
}
function createRotatingRpcJournal({source,processEpoch,clock}={}){
 if(!["CLIENT","WORKER"].includes(source)||!hex(processEpoch)||typeof clock!=="function")throw Error("invalid source context");
 let ordinal=0,releasedThrough=0,active=null,loss=0,last=-1,clockBroken=false;
 const segments=new Map();
 function lose(){loss=Math.min(MAX,loss+1);return null}
 function boundedClock(){
  let t;try{t=clock()}catch{clockBroken=true;return NaN}if(clockBroken||typeof t!=="number"||!Number.isFinite(t)||t<0||t<last){clockBroken=true;return NaN}
  last=t;return t;
 }
 function make(){
  if(segments.size>=SEGMENTS||ordinal>=0xffffffff)return null;
  const n=++ordinal,j=createRpcJournal({source,epoch:epochOf(processEpoch,n),clock:boundedClock,capacity:CAP});
  const s={n,j,revision:0,admissions:0,open:0,retired:false,keys:new Set(),summaries:[],acked:null};segments.set(n,s);active=s;return s;
 }
 function cut(s){
  return projectRpcCut({schema:SCHEMA,source,processEpoch,segment:s.n,revision:s.revision,processLoss:loss,admissions:s.admissions,open:s.open,retired:s.retired,closed:s.retired&&s.open===0,journal:s.j.snapshot(),summaries:s.summaries});
 }
 function retire(){
  if(active){active.retired=true;active.revision++;active=null;}
 }
 function begin(id){
  // All identity values are technical and local; authorization remains external.
  try{
   if(clockBroken||!id||!hex(id.traceRef)||!["AUTHORIZE","VALIDATE"].includes(id.hop)||!i(id.ordinal,1,256))return lose();
   const ident=Object.freeze({traceRef:id.traceRef,hop:id.hop,ordinal:id.ordinal});const k=identity(ident);
   if([...segments.values()].some(s=>s.keys.has(k)))return lose();
   if(active&&active.admissions>=ADMISSIONS)retire();
   const s=active||make();if(!s)return lose();
   const sink=s.j.begin(ident);if(!sink)return lose();
   s.admissions++;s.open++;s.revision++;s.keys.add(k);
   let closed=false,marked=false,attached=false;
   function close(){if(closed)return false;closed=true;s.open--;s.revision++;return true;}
   return Object.freeze({mark(stage,outcome="UNKNOWN",dueMs=null){
    if(closed||!segments.has(s.n)){lose();return false}
    const ok=sink.mark(stage,outcome,dueMs);if(ok)marked=true;s.revision++;return ok;
   },attachSummary(trace){
    // Existing AC C09 measured fields only. Invoke outside critical path.
    if(closed||!marked||attached){lose();return false}
    const x=projectC09Summary({source,identity:ident,trace});
    if(!x){lose();return false}attached=true;s.summaries.push(x);s.revision++;return true;
   },close,abandon(){if(closed)return false;lose();return close()}});
  }catch{return lose()}
 }
 function pending(){
  const out=[];for(const s of segments.values()){const x=cut(s);if(!x){lose();continue}if(!s.acked||!same(s.acked,ackFor(x)))out.push(x);}
  return out;
 }
 function acknowledge(a){
  // The transport authenticates the ACK as coming from the custodian. Merely
  // constructing an ACK-shaped object is not proof of persistence.
  if(!a||!i(a.segment,1,ordinal))return false;
  const s=segments.get(a.segment),x=s&&cut(s);
  if(!x)return false;
  const expected=ackFor(x);if(!Object.keys(expected).every(k=>a[k]===expected[k]))return false;
  s.acked=expected;
  // Release only a contiguous acknowledged prefix. Later acknowledgments
  // cannot conceal an earlier unacknowledged segment.
  for(;;){const n=segments.get(releasedThrough+1),v=n&&cut(n);if(!v?.closed||!n.acked||!same(n.acked,ackFor(v)))break;segments.delete(n.n);releasedThrough=n.n;}
  return true;
 }
 return Object.freeze({begin,retire,pending,acknowledge,health:()=>({source,processEpoch,segments:segments.size,releasedThrough,processLoss:loss,clockBroken,blocked:(!active||active.admissions>=ADMISSIONS)&&segments.size>=SEGMENTS})});
}
const blank=()=>({schema:LEDGER,entries:[],watermarks:[],pendingArchive:null});
function proofOf(raw,x){
 if(!raw||raw.source!==x.source||raw.processEpoch!==x.processEpoch||!i(raw.through,x.segment,0xffffffff)||!["ACKED_PREFIX","RETIRED_EPOCH"].includes(raw.basis))return null;
 return {source:x.source,processEpoch:x.processEpoch,through:raw.through,basis:raw.basis};
}
function archiveReceipt(r){
 if(!r||r.verified!==true||!digest(r.sha256)||typeof r.fileId!=="string"||!/^[A-Za-z0-9_-]{1,256}$/.test(r.fileId)||typeof r.logicalId!=="string"||!/^rpc-[a-f0-9]{64}$/.test(r.logicalId))return null;
 return {verified:true,fileId:r.fileId,sha256:r.sha256,logicalId:r.logicalId};
}
function archiveFloor(ledger,x){return ledger.watermarks.find(w=>group(w)===group(x))?.through??0;}
function projectLedger(raw){
 // C08 was never installed. A legacy-shaped value must not reset archive
 // watermarks. Any migration requires an explicit independently verified cut.
 if(!raw||raw.schema!==LEDGER||!Array.isArray(raw.entries)||raw.entries.length>RETAIN)return null;
 if(!Array.isArray(raw.watermarks)||raw.watermarks.length>MAX_WATERMARKS||!Object.hasOwn(raw,"pendingArchive"))return null;
 const watermarks=[],groups=new Set();for(const w of raw.watermarks){const receipt=archiveReceipt(w?.receipt);if(!w||!["CLIENT","WORKER"].includes(w.source)||!hex(w.processEpoch)||!i(w.through,1,0xffffffff)||!receipt||groups.has(group(w)))return null;groups.add(group(w));watermarks.push({source:w.source,processEpoch:w.processEpoch,through:w.through,receipt});}
 const entries=[],keys=new Set(),seen=new Set();
 for(const r of raw.entries){const x=projectRpcCut(r);if(!x||keys.has(key(x))||x.segment<=archiveFloor({watermarks},x))return null;keys.add(key(x));for(const ident of new Set(x.journal.rows.map(identity))){const k=x.source+":"+x.processEpoch+":"+ident;if(seen.has(k))return null;seen.add(k);}entries.push(x);}
 let pendingArchive=null;
 if(raw.pendingArchive!==null){const a=raw.pendingArchive,x=entries.find(v=>key(v)===a?.key),proof=x&&proofOf(a.proof,x);if(!x?.closed||!proof||!digest(a.sha256)||!/^rpc-[a-f0-9]{64}$/.test(a.logicalId)||x.segment!==archiveFloor({watermarks},x)+1)return null;pendingArchive={key:a.key,sha256:a.sha256,logicalId:a.logicalId,proof};}
 return {schema:LEDGER,entries,watermarks,pendingArchive};
}
function reconcile(old,x){
 if(!old)return true;
 if(x.revision<old.revision||x.processLoss<old.processLoss||x.admissions<old.admissions||x.journal.sequence<old.journal.sequence||x.journal.invalid<old.journal.invalid||old.journal.clockBroken&&!x.journal.clockBroken||old.retired&&!x.retired||old.closed&&!x.closed)return false;
 if(x.revision===old.revision){
  // Only source-wide loss may advance without a change to this segment.
  return same({...x,processLoss:old.processLoss},old);
 }
 if(old.closed||old.retired&&x.admissions!==old.admissions)return false;
 if(x.open>old.open+(x.admissions-old.admissions))return false;
 return old.journal.rows.every((r,j)=>same(r,x.journal.rows[j]))&&old.summaries.every((r,j)=>same(r,x.summaries[j]));
}
// Single writer. Load must return null only for an explicitly absent key;
// parse/read errors throw. save must be scoped to one dedicated private key.
// No automatic prune: full retention fails explicitly until verified archival.
function createRpcCustodian({load,save,admit,releaseProof,archive}={}){
 if([load,save,admit].some(f=>typeof f!=="function"))throw Error("missing custody adapter");
 const queue=new Map();let flight=null,flightKind=null,failures=0,rejected=0;
 function reject(reason){rejected=Math.min(MAX,rejected+1);return {ok:false,reason}}
 function offer(raw){
  const x=projectRpcCut(raw);if(!x)return reject("INVALID_CUT");
  try{if(admit(x)!==true)return reject("SOURCE_NOT_ADMITTED")}catch{return reject("SOURCE_NOT_ADMITTED")}
  const k=key(x),old=queue.get(k);
  if(old&&!reconcile(old,x))return reject("CONFLICTING_OR_STALE_PENDING");
  if(!old&&queue.size>=QUEUE)return reject("QUEUE_FULL");
  queue.set(k,x);return {ok:true,queued:true};
 }
 async function doDrain(){
  const batch=[...queue.values()];if(!batch.length)return {status:"EMPTY",acks:[]};
  try{
   const raw=await load(batch),old=raw===null?blank():projectLedger(raw);
   if(!old)throw Error("INVALID_STORED_LEDGER");
   const next={...old,entries:[...old.entries]},accepted=[],denied=[];
   for(const x of batch){
    if(x.segment<=archiveFloor(next,x)){denied.push({key:key(x),reason:"ARCHIVED_SEGMENT_REPLAY"});continue;}
    if(next.pendingArchive?.key===key(x)){denied.push({key:key(x),reason:"ARCHIVE_PENDING_FROZEN"});continue;}
    const idx=next.entries.findIndex(y=>key(y)===key(x));
    if(idx>=0&&!reconcile(next.entries[idx],x)){denied.push({key:key(x),reason:"CONFLICTING_OR_STALE_STORED"});continue}
    if(idx<0&&next.entries.length>=RETAIN){denied.push({key:key(x),reason:"ARCHIVE_REQUIRED"});continue}
    const trial={...next,entries:[...next.entries]};
    if(idx<0)trial.entries.push(x);else trial.entries[idx]=x;
    if(!projectLedger(trial)){denied.push({key:key(x),reason:"DUPLICATE_IDENTITY_OR_INVALID_LEDGER"});continue}
    next.entries=trial.entries;accepted.push(x);
   }
   // Terminal conflicts are explicit negative replies, never acknowledgments.
   // Retain archive-pressure cuts for retry; sender retains unacknowledged cuts.
   function releaseConflicts(){for(const d of denied)if(d.reason!=="ARCHIVE_REQUIRED"){
    const x=batch.find(b=>key(b)===d.key);if(same(queue.get(d.key),x))queue.delete(d.key);rejected=Math.min(MAX,rejected+1);
   }}
   if(!accepted.length){releaseConflicts();return {status:"BLOCKED",acks:[],denied};}
   if(!same(next,old))await save(next);
   const back=projectLedger(await load());
   if(!back||!same(back,next))throw Error("READBACK_MISMATCH");
   const acks=[];
   for(const x of accepted){acks.push(ackFor(x));if(same(queue.get(key(x)),x))queue.delete(key(x));}
   releaseConflicts();return {status:denied.length?"PARTIAL_READBACK":"READBACK_VERIFIED",acks,denied};
  }catch(e){failures=Math.min(MAX,failures+1);return {status:"PERSISTENCE_UNVERIFIED",reason:["INVALID_STORED_LEDGER","READBACK_MISMATCH"].includes(e?.message)?e.message:"ADAPTER_FAILURE",acks:[]}}
 }
 async function checkedSave(next){
  const p=projectLedger(next);if(!p||!same(p,next))throw Error("INVALID_NEXT_LEDGER");
  await save(next);const back=projectLedger(await load());if(!back||!same(back,next))throw Error("READBACK_MISMATCH");
 }
 async function doArchive(){
  if(typeof archive!=="function"||typeof releaseProof!=="function")return {status:"ARCHIVE_NOT_CONFIGURED"};
  try{
   const raw=await load([]),state=raw===null?blank():projectLedger(raw);
   if(!state)throw Error("INVALID_STORED_LEDGER");
   let pending=state.pendingArchive,cut;
   if(!pending){
    let proof=null;
    for(const x of state.entries){
     if(!x.closed||x.segment!==archiveFloor(state,x)+1)continue;
     if(!state.watermarks.some(w=>group(w)===group(x))&&state.watermarks.length>=MAX_WATERMARKS)continue;
     // Adapter must verify actual source release or definitive epoch retirement.
     // Never infer release from a sent ACK or source absence.
     try{proof=proofOf(await releaseProof({source:x.source,processEpoch:x.processEpoch,segment:x.segment}),x)}catch{proof=null}
     if(proof){cut=x;break}
    }
    if(!cut)return {status:state.entries.length?"NO_RELEASE_PROOF_OR_WATERMARK_CAP":"EMPTY"};
    const sha256=await hash(JSON.stringify(cut)),logicalId="rpc-"+await hash(key(cut));
    pending={key:key(cut),sha256,logicalId,proof};
    state.pendingArchive=pending;
    // Durable intent precedes remote operation; retry never changes the cut.
    await checkedSave(state);
   }else cut=state.entries.find(x=>key(x)===pending.key);
   if(!cut||await hash(JSON.stringify(cut))!==pending.sha256||"rpc-"+await hash(key(cut))!==pending.logicalId)throw Error("ARCHIVE_INTENT_MISMATCH");
   const r=archiveReceipt(await archive(cut,{sha256:pending.sha256,logicalId:pending.logicalId}));
   if(!r||r.sha256!==pending.sha256||r.logicalId!==pending.logicalId)throw Error("ARCHIVE_READBACK_UNVERIFIED");
   const w={source:cut.source,processEpoch:cut.processEpoch,through:cut.segment,receipt:r};
   const watermarks=[...state.watermarks],idx=watermarks.findIndex(z=>group(z)===group(w));
   if(idx<0)watermarks.push(w);else watermarks[idx]=w;
   const next={schema:LEDGER,entries:state.entries.filter(x=>key(x)!==pending.key),watermarks,pendingArchive:null};
   await checkedSave(next);
   return {status:"ARCHIVED_READBACK_VERIFIED",source:w.source,processEpoch:w.processEpoch,through:w.through,sha256:r.sha256};
  }catch(e){failures=Math.min(MAX,failures+1);return {status:"ARCHIVE_UNVERIFIED",reason:["INVALID_STORED_LEDGER","READBACK_MISMATCH","ARCHIVE_INTENT_MISMATCH","ARCHIVE_READBACK_UNVERIFIED","INVALID_NEXT_LEDGER"].includes(e?.message)?e.message:"ADAPTER_FAILURE"}}
 }
 function drain(){
  if(flight)return flightKind==="DRAIN"?flight:Promise.resolve({status:"BUSY",acks:[]});
  flightKind="DRAIN";flight=doDrain().finally(()=>{flight=null;flightKind=null});return flight;
 }
 function archiveOne(){
  if(flight)return flightKind==="ARCHIVE"?flight:Promise.resolve({status:"BUSY"});
  flightKind="ARCHIVE";flight=doArchive().finally(()=>{flight=null;flightKind=null});return flight;
 }
 return Object.freeze({offer,drain,archiveOne,health:()=>({pending:queue.size,failures,rejected,readbackIsNotCrashGuarantee:true,archivalRequiredBeforePrune:true})});
}
const LIMITS=Object.freeze({ringRows:CAP,admissionsPerSegment:ADMISSIONS,sourceSegments:SEGMENTS,custodySegments:RETAIN,queue:QUEUE,archiveWatermarks:MAX_WATERMARKS});

return Object.freeze({createRotatingRpcJournal,createRpcCustodian,projectRpcCut,LIMITS});
})();
const a=(function(){const {createRpcCustodian,projectRpcCut}=c;// OBS C10: cold, per-epoch archive index in existing telemetry metadata.
// No DB upgrade, listener, timer, network, permission, or platform operation.
// One authenticated worker writer. All changes share one IDB transaction.
const ROOT="obs-rpc-index/v1/root",PREFIX="obs-rpc-index/v1/epoch/",MEMBER_PREFIX="obs-rpc-index/v2/member/",ANCHOR="signalObsRpcIndexAnchorV1",LEGACY="signalObsRpcCustodyV1";
const SCHEMA="si-obs-rpc-index-root/v2",LEDGER="si-obs-rpc-custody/v2",MAX=Number.MAX_SAFE_INTEGER;
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const hex=x=>typeof x==="string"&&/^[a-f0-9]{32}$/.test(x);
const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const integer=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const group=x=>x.source+":"+x.processEpoch;
const validGroup=x=>typeof x==="string"&&/^(CLIENT|WORKER):[a-f0-9]{32}$/.test(x);
const request=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error||Error("idb-request"))});
const done=tx=>new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error("idb-abort"));tx.onerror=()=>reject(tx.error||Error("idb-error"))});
const receipt=r=>r&&Object.keys(r).length===4&&r.verified===true&&hash(r.sha256)&&typeof r.logicalId==="string"&&/^rpc-[a-f0-9]{64}$/.test(r.logicalId)&&typeof r.fileId==="string"&&/^[A-Za-z0-9_-]{1,256}$/.test(r.fileId);
function floorValid(w,k){
 return w&&group(w)===k&&validGroup(k)&&integer(w.through,1,0xffffffff)&&receipt(w.receipt)&&Object.keys(w).length===4;
}
function rootValid(r,instance){
 return r&&r.schema===SCHEMA&&r.instance===instance&&integer(r.revision,0,MAX)&&integer(r.floorCount,0,MAX)&&Array.isArray(r.entries)&&r.entries.length<=16&&r.entries.every(x=>projectRpcCut(x)&&eq(projectRpcCut(x),x))&&Object.hasOwn(r,"pendingArchive");
}
function value(row,key){if(row===undefined)return undefined;if(!row||row.key!==key||!Object.hasOwn(row,"value"))throw Error("invalid-metadata-record");return row.value}
function createRpcIndexedAdapter({open,storage,keyRange,freshInstallId}={}){
 if(typeof open!=="function"||!storage||typeof storage.get!=="function"||typeof storage.set!=="function"||typeof keyRange?.bound!=="function"||(freshInstallId!==undefined&&!hex(freshInstallId)))throw Error("missing-index-context");
 const range=keyRange.bound(PREFIX,PREFIX+"\uffff"),memberRange=keyRange.bound(MEMBER_PREFIX,MEMBER_PREFIX+"\uffff");
 let instance=null,initializing=null,scope=[],snapshot=null,poisoned=false;
 async function transaction(mode,fn){
  const db=await open(),tx=db.transaction("metadata",mode),finished=done(tx);finished.catch(()=>{});
  try{const r=await fn(tx.objectStore("metadata"));await finished;return r}
  catch(e){try{tx.abort()}catch{}await finished.catch(()=>{});throw e}
 }
 async function readAnchor(){
  const data=await storage.get([ANCHOR,LEGACY]);
  if(!data||typeof data!=="object"||Array.isArray(data)||Object.hasOwn(data,LEGACY))throw Error("legacy-or-invalid-anchor");
  if(!Object.hasOwn(data,ANCHOR))return null;
  const a=data[ANCHOR];if(!a||typeof a!=="object"||Array.isArray(a)||!Object.hasOwn(a,"schema")||!Object.hasOwn(a,"instance")||a.schema!==1||!hex(a.instance)||Object.keys(a).length!==2)throw Error("invalid-anchor");return {schema:1,instance:a.instance};
 }
 async function readRoot(){
  return transaction("readonly",async s=>({root:value(await request(s.get(ROOT)),ROOT),count:await request(s.count(range)),members:await request(s.count(memberRange))}));
 }
 async function init(){
  if(poisoned)throw Error("index-context-poisoned");
  if(instance)return instance;
  if(initializing)return initializing;
  initializing=(async()=>{
   const a=await readAnchor(),{root,count,members}=await readRoot();
   if(a===null&&root===undefined&&count===0&&members===0){
    // Fresh install is an explicit external authority, not inferred from absence.
    // Anchor first: interruption before root creation denies future initialization.
    if(!freshInstallId)throw Error("fresh-install-not-authorized");
    const anchor={schema:1,instance:freshInstallId};await storage.set({[ANCHOR]:anchor});
    if(!eq(await readAnchor(),anchor))throw Error("anchor-readback");
    await transaction("readwrite",async s=>{
     if(await request(s.get(ROOT))!==undefined||await request(s.count(range))!==0||await request(s.count(memberRange))!==0)throw Error("genesis-conflict");
     await request(s.add({key:ROOT,value:{schema:SCHEMA,instance:anchor.instance,revision:0,floorCount:0,entries:[],pendingArchive:null}}));
    });
    const b=await readRoot();if(!rootValid(b.root,anchor.instance)||b.count!==0||b.members!==0||b.root.revision!==0)throw Error("genesis-readback");
    instance=anchor.instance;return instance;
   }
   if(!a||!rootValid(root,a.instance)||count!==root.floorCount||members!==root.floorCount)throw Error("index-anchor-or-count-mismatch");
   instance=a.instance;return instance;
  })();
  try{return await initializing}catch(e){poisoned=true;throw e}finally{initializing=null}
 }
 async function checkRoot(s){
  const r=value(await request(s.get(ROOT)),ROOT),count=await request(s.count(range)),members=await request(s.count(memberRange));
  if(!rootValid(r,instance)||count!==r.floorCount||members!==r.floorCount)throw Error("index-root-or-count-mismatch");return r;
 }
 async function readFloor(s,k){
  const row=value(await request(s.get(PREFIX+k)),PREFIX+k),member=value(await request(s.get(MEMBER_PREFIX+k)),MEMBER_PREFIX+k);
  // Paired membership witness: distinguish a new epoch from an isolated missing
  // floor even when a different record preserves the global cardinality.
  // Both are atomic in the same transaction; this is not protection against
  // a coordinated rewrite of both records and the root.
  if(row===undefined&&member===undefined)return null;
  if(!floorValid(row,k)||!floorValid(member,k)||row.through!==member.through||
     row.receipt.verified!==member.receipt.verified||row.receipt.fileId!==member.receipt.fileId||
     row.receipt.sha256!==member.receipt.sha256||row.receipt.logicalId!==member.receipt.logicalId)throw Error("epoch-membership-mismatch");
  return row;
 }
 async function load(requested){
  await init();
  // Revalidate anchor on every load. Explicit clear or account/installation
  // replacement is not a fresh ledger; no silent genesis in an open worker.
  const a=await readAnchor();if(a?.instance!==instance){poisoned=true;throw Error("anchor-changed")}
  const v=await transaction("readonly",async s=>{
   const root=await checkRoot(s);
   if(requested!==undefined){
    if(!Array.isArray(requested)||requested.length>8||requested.some(x=>!validGroup(group(x))))throw Error("invalid-read-scope");
    scope=[...new Set([...root.entries.map(group),...requested.map(group)])];
   }else scope=[...new Set([...scope,...root.entries.map(group)])];
   if(scope.length>24)throw Error("hot-index-window");
   const rows=new Map();
   for(const k of scope)rows.set(k,await readFloor(s,k));
   const ledger={schema:LEDGER,entries:root.entries,watermarks:[...rows.values()].filter(Boolean),pendingArchive:root.pendingArchive};
   return {root,rows,ledger};
  });
  snapshot=v;return structuredClone(v.ledger);
 }
 async function save(next){
  if(!snapshot||!next||next.schema!==LEDGER||!Array.isArray(next.entries)||next.entries.length>16||!Array.isArray(next.watermarks)||next.watermarks.length>24||!Object.hasOwn(next,"pendingArchive"))throw Error("invalid-index-save");
  const a=await readAnchor();if(a?.instance!==instance){poisoned=true;throw Error("anchor-changed")}
  const before=snapshot,prior=before.rows,after=new Map(),changed=[];
  for(const w of next.watermarks){
   const k=group(w);if(!validGroup(k)||!prior.has(k)||!floorValid(w,k)||after.has(k))throw Error("invalid-floor-update");
   const old=prior.get(k);
   if(old){if(w.through<old.through||w.through===old.through&&!eq(w,old)||w.through>old.through+1)throw Error("nonmonotone-floor")}
   else if(w.through!==1)throw Error("missing-prefix");
   after.set(k,w);if(!eq(w,old))changed.push([k,w]);
  }
  for(const [k,w] of prior)if(w&&!after.has(k))throw Error("floor-deletion-forbidden");
  // An archive updates exactly one floor, after remote readback, along with
  // removal of its frozen local cut. No separate index/ledger commit.
  if(changed.length>1)throw Error("multi-floor-update");
  if(changed.length){
   const [k,w]=changed[0],f=before.root.pendingArchive;
   const cut=before.root.entries.find(x=>group(x)===k&&x.segment===w.through);
   if(!cut?.closed||f?.key!==k+":"+w.through||f.sha256!==w.receipt.sha256||f.logicalId!==w.receipt.logicalId||next.pendingArchive!==null||next.entries.some(x=>group(x)===k&&x.segment===w.through))throw Error("unbound-floor-update");
   const expected=before.root.entries.filter(x=>x!==cut);
   if(!eq(expected,next.entries))throw Error("unexpected-cut-removal");
  }else{
   // Non-archive writes may append or extend, never drop a stored cut.
   for(const old of before.root.entries)if(!next.entries.some(x=>group(x)===group(old)&&x.segment===old.segment))throw Error("cut-deletion-without-floor");
  }
  if(before.root.revision>=MAX)throw Error("index-revision-exhausted");
  const nextRoot={...before.root,revision:before.root.revision+1,floorCount:before.root.floorCount+changed.filter(([k])=>!prior.get(k)).length,entries:next.entries,pendingArchive:next.pendingArchive};
  if(!rootValid(nextRoot,instance))throw Error("invalid-next-root");
  await transaction("readwrite",async s=>{
   const r=await checkRoot(s);if(!eq(r,before.root))throw Error("root-compare-and-swap");
   for(const [k,w] of prior)if(!eq(await readFloor(s,k),w))throw Error("floor-compare-and-swap");
   for(const [k,w] of changed){await request(s.put({key:PREFIX+k,value:w}));await request(s.put({key:MEMBER_PREFIX+k,value:w}));}
   await request(s.put({key:ROOT,value:nextRoot}));
   if(await request(s.count(range))!==nextRoot.floorCount||await request(s.count(memberRange))!==nextRoot.floorCount)throw Error("floor-count-after-write");
  });
  // Read-back includes the just archived group even if it has no hot cut.
  scope=[...after.keys(),...scope.filter(k=>!after.has(k))];snapshot=null;
 }
 return Object.freeze({load,save});
}
function createIndexedRpcCustodian({open,storage,keyRange,freshInstallId,admit,releaseProof,archive}={}){
 const adapter=createRpcIndexedAdapter({open,storage,keyRange,freshInstallId});
 return createRpcCustodian({...adapter,admit,releaseProof,archive});
}
const INDEX_KEYS=Object.freeze({ROOT,PREFIX,MEMBER_PREFIX,ANCHOR,LEGACY});

return Object.freeze({createIndexedRpcCustodian,INDEX_KEYS});
})();
Object.defineProperty(global,"SignalObsRpcRuntime",{value:Object.freeze({buildId:"567a2dcf8c82f2def3aafbe9a77d7b21cf6fd4abe55c7c0f2f1763826f86858e",...j,...s,...c,...a}),writable:false,configurable:false});
}catch(_){/* Optional diagnostics unavailable; never change AC authorization. */}
})(typeof self!=="undefined"?self:globalThis);
