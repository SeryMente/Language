/* OBS C16 - shared custody coordinator, candidate, no automatic mount.
 * Private General/OBS factory and authenticated binding callbacks only.
 * Do not export this object into a web message listener or MAIN world.
 * Never creates identity, grant, genesis, retirement, listener, timer or IPC.
 */
const BUILD="567a2dcf8c82f2def3aafbe9a77d7b21cf6fd4abe55c7c0f2f1763826f86858e";
const HEX=/^[a-f0-9]{32}$/;
const MAX_SOURCES=8,MAX_BATCH=4,MAX_SEG=0xffffffff;
const ACK_KEYS=["schema","source","processEpoch","segment","epoch","revision","sequence","processLoss","closed","readbackVerified"];
const group=(s,e)=>s+":"+e,validSeg=n=>Number.isSafeInteger(n)&&n>=1&&n<=MAX_SEG;
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function expected(c){return {schema:"si-obs-rpc-ack/v1",source:c.source,processEpoch:c.processEpoch,segment:c.segment,epoch:c.journal.epoch,revision:c.revision,sequence:c.journal.sequence,processLoss:c.processLoss,closed:c.closed,readbackVerified:true}}
function ackMatch(a,b){return !!a&&typeof a==="object"&&!Array.isArray(a)&&Object.keys(a).length===ACK_KEYS.length&&ACK_KEYS.every(k=>Object.hasOwn(a,k)&&a[k]===b[k])}
function empty(status){return {status,acks:[]}}
export function createSharedRpcCoordinator({runtime,authorizedFactory,allowIdle,authorizeBinding,readVerifiedContinuity}={}){
 const d=Object.getOwnPropertyDescriptor(runtime??{},"buildId");
 if(!runtime||!Object.isFrozen(runtime)||d?.value!==BUILD||d.writable!==false||d.configurable!==false||typeof runtime.projectRpcCut!=="function")throw Error("runtime-pin");
 if([authorizedFactory,allowIdle,authorizeBinding].some(f=>typeof f!=="function"))throw Error("missing-authority");
 let custody=null,factoryAttempted=false,flight=false,admission=null;
 const sources=new Map(),usedBindings=new WeakSet();
 function idle(){try{return allowIdle()===true}catch{return false}}
 function current(s){
  try{return !!s&&!s.revoked&&sources.get(s.key)===s&&s.currentBinding()===s.binding&&authorizeBinding(s.binding,s.source,s.epoch)===true}
  catch{return false}
 }
 function admissible(s){return idle()&&current(s)}
 function admit(x){
  try{return !!admission&&admissible(admission.s)&&x.source===admission.s.source&&x.processEpoch===admission.s.epoch&&eq(x,admission.cut)}
  catch{return false}
 }
 // This is an upper bound on issued closed ACKs, NOT proof of receipt.
 // Sparse acknowledgments may cover at most four outstanding source segments.
 function noteIssued(s,a){
  if(!a.closed||a.segment<=s.issuedThrough)return;
  if(a.segment>s.issuedThrough+MAX_BATCH)return;
  s.sparse.add(a.segment);
  while(s.sparse.delete(s.issuedThrough+1))s.issuedThrough++;
 }

 // Optional independently authenticated, durable continuity evidence from
 // General. This is a private trusted callback, NEVER a message payload,
 // ACK-shaped object, source absence or timeout. The callback must verify
 // the receipt bytes, authority, exact epoch and segment; shape alone
 // cannot authenticate. No default, no synthetic production authorization.
 async function continuity(x,basis){
  if(typeof readVerifiedContinuity!=="function"||!idle())return null;
  const request=Object.freeze({source:x.source,processEpoch:x.processEpoch,segment:x.segment,basis});
  try{
   const p=await readVerifiedContinuity(request);
   if(!idle()||!p||p.verified!==true||p.source!==request.source||p.processEpoch!==request.processEpoch||p.segment!==request.segment||p.basis!==basis||typeof p.receiptSha256!=="string"||!/^[a-f0-9]{64}$/.test(p.receiptSha256))return null;
   return {source:x.source,processEpoch:x.processEpoch,through:x.segment,basis};
  }catch{return null}
 }
 async function releaseProof(x){
  if(!idle()||!["CLIENT","WORKER"].includes(x?.source)||!HEX.test(x?.processEpoch||"")||!validSeg(x?.segment))return null;
  const k=group(x.source,x.processEpoch),s=sources.get(k);
  if(!s){
   // A retired epoch can be archived only with independent, explicit,
   // definitive retirement evidence. Lack of a binding is NOT retirement.
   const p=await continuity(x,"RETIRED_EPOCH");
   return p&&!sources.has(k)&&idle()?p:null;
  }
  if(!admissible(s))return null;
  let p;try{p=await s.readReleaseProof(x.segment)}catch{return null}
  if(!admissible(s)||!p||p.basis!=="ACKED_PREFIX"||p.source!==s.source||p.processEpoch!==s.epoch||!validSeg(p.through)||p.through<x.segment)return null;
  if(s.issuedThrough>=x.segment){
   if(p.through>s.issuedThrough)return null;
   return {source:s.source,processEpoch:s.epoch,through:p.through,basis:"ACKED_PREFIX"};
  }
  // Worker restart may lose the in-memory issued-ACK prefix. A verified
  // durable receipt of this exact closed segment AND the live source's
  // current authenticated release proof are both required. No mutation
  // of the in-memory high-water mark and no inference across segments.
  const restored=await continuity(x,"ACKED_PREFIX");
  return restored&&admissible(s)?restored:null;
 }
 function getCustody(){
  if(custody)return custody;if(factoryAttempted||!idle())return null;
  factoryAttempted=true;
  try{const c=authorizedFactory(Object.freeze({admit,releaseProof}));if(!c||["offer","drain","archiveOne"].some(k=>typeof c[k]!=="function"))return null;custody=c;return c}catch{return null}
 }
 function registerSource({source,processEpoch,binding,currentBinding,readReleaseProof}={}){
  // Caller owns authentic document/worker identity and permanent retirement.
  // Reusing an epoch across different bindings is prohibited by authorizeBinding.
  if(!["CLIENT","WORKER"].includes(source)||typeof processEpoch!=="string"||!HEX.test(processEpoch)||!binding||typeof binding!=="object"||!Object.isFrozen(binding)||typeof currentBinding!=="function"||typeof readReleaseProof!=="function")return null;
  const key=group(source,processEpoch);
  if(sources.size>=MAX_SOURCES||sources.has(key)||usedBindings.has(binding))return null;
  const s={key,source,epoch:processEpoch,binding,currentBinding,readReleaseProof,revoked:false,issuedThrough:0,sparse:new Set()};
  try{if(currentBinding()!==binding||authorizeBinding(binding,source,processEpoch)!==true)return null}catch{return null}
  sources.set(key,s);usedBindings.add(binding);
  async function exchange(input){
   if(!admissible(s))return empty("NOT_ADMITTED");
   if(flight)return empty("BUSY");
   let cuts;
   try{
    if(input?.source!==s.source||input?.processEpoch!==s.epoch||!Array.isArray(input.cuts)||input.cuts.length<1||input.cuts.length>MAX_BATCH)return empty("INVALID_BATCH");
    cuts=input.cuts.map(x=>runtime.projectRpcCut(x));
    if(cuts.some(c=>!c||c.source!==s.source||c.processEpoch!==s.epoch)||new Set(cuts.map(x=>x.segment)).size!==cuts.length)return empty("INVALID_BATCH");
   }catch{return empty("INVALID_BATCH")}
   flight=true;
   try{
    const c=getCustody();if(!c||!admissible(s))return empty("CUSTODY_UNAVAILABLE");
    const offered=[];
    for(const cut of cuts){
     if(!admissible(s))break;
     admission={s,cut};try{if(c.offer(cut)?.ok===true)offered.push(expected(cut))}finally{admission=null}
    }
    if(!offered.length)return empty("NO_ADMITTED_CUT");
    if(!admissible(s))return empty("DEFERRED_BEFORE_DRAIN");
    const r=await c.drain();
    if(!admissible(s))return empty("DEFERRED_AFTER_DRAIN");
    if(!["READBACK_VERIFIED","PARTIAL_READBACK"].includes(r?.status)||!Array.isArray(r.acks)||r.acks.length>8)return empty("READBACK_UNVERIFIED");
    const acks=[],seen=new Set();
    for(const a of r.acks){
     if(!admissible(s))return empty("DEFERRED_AFTER_DRAIN");
     const want=offered.find(x=>ackMatch(a,x));
     if(!want||seen.has(want.segment))continue;
     seen.add(want.segment);acks.push(want);
    }
    if(!admissible(s))return empty("DEFERRED_AFTER_DRAIN");
    for(const a of acks)noteIssued(s,a);
    // Other-source ACKs remain undelivered: producer retains and retries its
    // exact cut. Already-admitted queued evidence may persist on later drain;
    // revocation never authorizes a new cut, ACK or archival.
    return {status:acks.length===cuts.length?"READBACK_VERIFIED":acks.length?"PARTIAL_READBACK":"READBACK_UNVERIFIED",acks};
   }catch{return empty("CUSTODY_UNAVAILABLE")}finally{admission=null;flight=false}
  }
  function revoke(){s.revoked=true;if(sources.get(key)===s)sources.delete(key);s.sparse.clear()}
  return Object.freeze({exchange,revoke});
 }
 async function archiveOne(){
  // Invoke only from an existing admitted idle operation, never AC critical path.
  if(!idle())return {status:"NOT_ADMITTED"};
  if(flight)return {status:"BUSY"};
  flight=true;
  try{const c=getCustody();if(!c||!idle())return {status:"CUSTODY_UNAVAILABLE"};return await c.archiveOne()}
  catch{return {status:"ARCHIVE_UNVERIFIED"}}finally{flight=false}
 }
 return Object.freeze({registerSource,archiveOne,health:()=>({sources:sources.size,busy:flight,factoryAttempted})});
}
