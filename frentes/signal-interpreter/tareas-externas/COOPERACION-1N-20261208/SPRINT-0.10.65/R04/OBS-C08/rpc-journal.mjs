// OBS C07: bounded, passive latency witness. No timer, message, storage,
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
export function createRpcJournal({source,epoch,clock,capacity=128}={}){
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
export function projectRpcJournal(x){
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
export function diagnoseRpc({identity,client,worker,calibration=null}={}){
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
