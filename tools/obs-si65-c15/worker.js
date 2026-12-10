// Fixture ONLY: real extension message sender + actual IndexedDB. No live portal.
// The explicit genesis, producer authority and ACK confirmation below are test
// policy, not authorization for the installed product or a new product listener.
importScripts("telemetry-db.js","obs-rpc-runtime.js");
const R=SignalObsRpcRuntime,K=R.INDEX_KEYS,open=()=>KhoraTelemetryDB.open();
const BUILD="567a2dcf8c82f2def3aafbe9a77d7b21cf6fd4abe55c7c0f2f1763826f86858e",EPOCH="00000000000000000000000000000901";
if(R.buildId!==BUILD)throw Error("build");
const instance=crypto.randomUUID(),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const rq=r=>new Promise((yes,no)=>{r.onsuccess=()=>yes(r.result);r.onerror=()=>no(r.error)});
async function tx(mode,fn){const db=await open(),t=db.transaction("metadata",mode);const done=new Promise((yes,no)=>{t.oncomplete=yes;t.onabort=t.onerror=()=>no(t.error||Error("aborted"))});done.catch(()=>{});try{const v=await fn(t.objectStore("metadata"));await done;return v}catch(e){try{t.abort()}catch{}await done.catch(()=>{});throw e}}
const read=k=>tx("readonly",s=>rq(s.get(k))).then(x=>x?.value),put=(key,value)=>tx("readwrite",s=>rq(s.put({key,value})));
const root=()=>read(K.ROOT),hash=async x=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(x)))),x=>x.toString(16).padStart(2,"0")).join("");
let binding=null,custody=null,admission=null,acks=new Map(),through=0,archiveCalls=0,bindingFlight=false;
function source(s,url){return s?.id===chrome.runtime.id&&s.url===chrome.runtime.getURL(url)&&s.frameId===0&&typeof s.documentId==="string"&&s.documentId.length>0&&Number.isInteger(s.tab?.id)&&s.documentLifecycle==="active"}
function bound(s){return source(s,"fixture.html")&&binding&&binding.doc===s.documentId&&binding.tab===s.tab.id}
function getCustody(fresh=false){if(custody)return custody;custody=R.createIndexedRpcCustodian({open,storage:chrome.storage.local,keyRange:IDBKeyRange,...(fresh?{freshInstallId:"00000000000000000000000000009999"}:{}),admit:x=>!!binding&&admission===x.processEpoch&&x.source==="CLIENT"&&x.processEpoch===binding.epoch,releaseProof:x=>binding&&x.source==="CLIENT"&&x.processEpoch===binding.epoch&&through>=x.segment?{source:x.source,processEpoch:x.processEpoch,through,basis:"ACKED_PREFIX"}:null,archive:async(x,m)=>{archiveCalls++;if(await hash(x)!==m.sha256)throw Error("archive digest");const key="fixture-remote/"+m.logicalId,old=await read(key);if(old&&!same(old,x))throw Error("archive conflict");if(!old)await put(key,x);if(!same(await read(key),x))throw Error("archive readback");return {verified:true,sha256:m.sha256,logicalId:m.logicalId,fileId:"fixture-file"}}});return custody}
async function offer(m,s){
 if(!bound(s))return {status:"SOURCE_DENIED"};
 const x=R.projectRpcCut(m.cut);if(!x||x.source!=="CLIENT"||x.processEpoch!==binding.epoch)return {status:"CUT_DENIED"};
 const c=getCustody();let a;try{admission=binding.epoch;a=c.offer(x)}finally{admission=null}
 if(!a.ok)return {status:a.reason};
 const d=await c.drain(),ack=d.acks.find(z=>z.source===x.source&&z.processEpoch===x.processEpoch&&z.segment===x.segment&&z.revision===x.revision);
 if(!ack)return {status:d.status,acks:0};
 acks.set(x.segment,ack);return {status:"READBACK_VERIFIED",ack};
}
async function handle(m,s){
 if(m?.kind==="BIND"){
  if(!source(s,"fixture.html")||m.epoch!==EPOCH)return {status:"SOURCE_DENIED"};
  if(bindingFlight||binding)return {status:"ALREADY_BOUND"};
  bindingFlight=true;
  try{const p=await chrome.storage.local.get(["fixtureGenesisUsed"]);if(p.fixtureGenesisUsed||await root())return {status:"EXPLICIT_REBIND_REQUIRED"};await chrome.storage.local.set({fixtureGenesisUsed:true});binding={doc:s.documentId,tab:s.tab.id,epoch:EPOCH};getCustody(true);return {status:"BOUND",senderVerified:true}}finally{bindingFlight=false}
 }
 if(m?.kind==="OFFER")return offer(m,s);
 if(m?.kind==="CONFIRM"){
  if(!bound(s))return {status:"SOURCE_DENIED"};
  if(!Number.isSafeInteger(m.through)||m.through!==2||!Array.isArray(m.acks)||m.acks.length!==2||!m.acks.every((a,i)=>same(a,acks.get(i+1))&&a.closed===true&&a.readbackVerified===true))return {status:"PROOF_DENIED"};
  through=m.through;return {status:"CONFIRMED",through};
 }
 if(m?.kind==="INSPECT"||m?.kind==="ARCHIVE"){
  if(!source(s,"control.html"))return {status:"CONTROL_DENIED"};
  let outcome=null;if(m.kind==="ARCHIVE")outcome=await getCustody().archiveOne();
  const x=await root();return {status:"INSPECTED",instance,archiveStatus:outcome?.status??null,archiveCalls,retained:x?.entries?.length??null,floors:x?.floorCount??null,through,entries:x?.entries?.map(e=>({segment:e.segment,closed:e.closed,sequence:e.journal.sequence,summaryCount:e.summaries.length,hasTimeout:e.journal.rows.some(r=>r.stage==="RESOLVED"&&r.outcome==="TIMEOUT"),hasLate:e.journal.rows.some(r=>r.stage==="RAW_CALLBACK"&&r.outcome==="LATE")}))??[]};
 }
 return {status:"UNSUPPORTED"};
}
chrome.runtime.onMessage.addListener((m,s,reply)=>{handle(m,s).then(reply,e=>reply({status:"ERROR",error:String(e.message||e)}));return true});
