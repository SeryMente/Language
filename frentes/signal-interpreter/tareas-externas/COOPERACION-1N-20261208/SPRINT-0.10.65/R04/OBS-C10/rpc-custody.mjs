// OBS C08: bounded source rotation + asynchronous read-back custody for C07.
// No authorization operations, runtime listeners, timers or network. Storage
// functions must be supplied by the single authenticated worker integration.
import {createRpcJournal,projectRpcJournal} from "./rpc-journal.mjs";
import {projectC09Summary,reprojectC09Summary} from "./ac-c09-summary.mjs";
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
export function projectRpcCut(x){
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
export function createRotatingRpcJournal({source,processEpoch,clock}={}){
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
export function createRpcCustodian({load,save,admit,releaseProof,archive}={}){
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
export const LIMITS=Object.freeze({ringRows:CAP,admissionsPerSegment:ADMISSIONS,sourceSegments:SEGMENTS,custodySegments:RETAIN,queue:QUEUE,archiveWatermarks:MAX_WATERMARKS});
