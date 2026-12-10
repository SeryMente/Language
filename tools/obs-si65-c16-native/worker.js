// Fixture only. The exact candidate has no production listener.
import "./telemetry-db.js";import "./obs-rpc-runtime.js";
import {createSharedRpcCoordinator} from "./shared-rpc-coordinator.mjs";
const R=globalThis.SignalObsRpcRuntime,K=R.INDEX_KEYS,open=()=>globalThis.KhoraTelemetryDB.open(),EPOCH="00000000000000000000000000000901",WEPOCH="00000000000000000000000000000902";
const instance=crypto.randomUUID(),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const rq=r=>new Promise((yes,no)=>{r.onsuccess=()=>yes(r.result);r.onerror=()=>no(r.error)});
async function tx(mode,fn){const db=await open(),t=db.transaction("metadata",mode);const done=new Promise((yes,no)=>{t.oncomplete=yes;t.onabort=t.onerror=()=>no(t.error||Error("aborted"))});done.catch(()=>{});try{const v=await fn(t.objectStore("metadata"));await done;return v}catch(e){try{t.abort()}catch{}await done.catch(()=>{});throw e}}
const read=k=>tx("readonly",s=>rq(s.get(k))).then(x=>x?.value),put=(key,value)=>tx("readwrite",s=>rq(s.put({key,value})));
const root=()=>read(K.ROOT),hash=async x=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(x)))),x=>x.toString(16).padStart(2,"0")).join("");
let binding=null,clientApi=null,workerBinding=null,workerApi=null,workerJournal=null,acks=new Map(),through=0,archiveCalls=0,bindingFlight=false,factoryCount=0,genesisAuthorized=false;
function source(s,url){return s?.id===chrome.runtime.id&&s.url===chrome.runtime.getURL(url)&&s.frameId===0&&typeof s.documentId==="string"&&s.documentId.length>0&&Number.isInteger(s.tab?.id)&&s.documentLifecycle==="active"}
function bound(s){return source(s,"fixture.html")&&binding&&binding.doc===s.documentId&&binding.tab===s.tab.id}
const coord=createSharedRpcCoordinator({runtime:R,allowIdle:()=>true,authorizeBinding:(b,s,e)=>s==="CLIENT"&&e===EPOCH&&b===binding||s==="WORKER"&&e===WEPOCH&&b===workerBinding,authorizedFactory:({admit,releaseProof})=>{
 factoryCount++;const fresh=genesisAuthorized;genesisAuthorized=false;
 return R.createIndexedRpcCustodian({open,storage:chrome.storage.local,keyRange:IDBKeyRange,...(fresh?{freshInstallId:"00000000000000000000000000009999"}:{}),admit,releaseProof,archive:async(x,m)=>{archiveCalls++;if(await hash(x)!==m.sha256)throw Error("archive digest");const key="fixture-remote/"+m.logicalId,old=await read(key);if(old&&!same(old,x))throw Error("archive conflict");if(!old)await put(key,x);if(!same(await read(key),x))throw Error("archive readback");return {verified:true,sha256:m.sha256,logicalId:m.logicalId,fileId:"fixture-file"}}})
}});
async function offer(m,s){
 if(!bound(s)||!clientApi)return {status:"SOURCE_DENIED"};
 const x=R.projectRpcCut(m.cut);if(!x||x.source!=="CLIENT"||x.processEpoch!==EPOCH)return {status:"CUT_DENIED"};
 const d=await clientApi.exchange({source:"CLIENT",processEpoch:EPOCH,cuts:[x]});
 const ack=d.acks?.find(z=>z.segment===x.segment&&z.revision===x.revision);
 if(!ack)return {status:d.status,acks:0};acks.set(x.segment,ack);return {status:"READBACK_VERIFIED",ack}
}
async function handle(m,s){
 if(m?.kind==="BIND"){
  if(!source(s,"fixture.html")||m.epoch!==EPOCH)return {status:"SOURCE_DENIED"};
  if(bindingFlight||binding)return {status:"ALREADY_BOUND"};bindingFlight=true;
  try{const p=await chrome.storage.local.get(["fixtureGenesisUsed"]);if(p.fixtureGenesisUsed||await root())return {status:"EXPLICIT_REBIND_REQUIRED"};await chrome.storage.local.set({fixtureGenesisUsed:true});genesisAuthorized=true;
  binding=Object.freeze({doc:s.documentId,tab:s.tab.id});
  clientApi=coord.registerSource({source:"CLIENT",processEpoch:EPOCH,binding,currentBinding:()=>binding,readReleaseProof:segment=>through>=segment?{source:"CLIENT",processEpoch:EPOCH,through,basis:"ACKED_PREFIX"}:null});
  if(!clientApi)throw Error("binding rejected");return {status:"BOUND",senderVerified:true}}finally{bindingFlight=false}
 }
 if(m?.kind==="OFFER")return offer(m,s);
 if(m?.kind==="CONFIRM"){
  if(!bound(s))return {status:"SOURCE_DENIED"};
  if(m.through!==2||!Array.isArray(m.acks)||m.acks.length!==2||!m.acks.every((a,i)=>same(a,acks.get(i+1))&&a.closed===true&&a.readbackVerified===true))return {status:"PROOF_DENIED"};
  through=m.through;return {status:"CONFIRMED",through}
 }
 if(m?.kind==="WORKER_DRAIN"){
  if(!source(s,"control.html")||!binding||workerApi)return {status:"CONTROL_DENIED"};
  let time=0;workerJournal=R.createRotatingRpcJournal({source:"WORKER",processEpoch:WEPOCH,clock:()=>++time});
  for(let n=1;n<=2;n++){const h=workerJournal.begin({traceRef:(n+100).toString(16).padStart(32,"0"),hop:"VALIDATE",ordinal:n});h.mark("RECEIVE","OK");h.mark("RESPONSE_READY","DENIED");h.close();workerJournal.retire()}
  workerBinding=Object.freeze({});workerApi=coord.registerSource({source:"WORKER",processEpoch:WEPOCH,binding:workerBinding,currentBinding:()=>workerBinding,readReleaseProof:segment=>workerJournal.health().releasedThrough>=segment?{source:"WORKER",processEpoch:WEPOCH,through:workerJournal.health().releasedThrough,basis:"ACKED_PREFIX"}:null});
  if(!workerApi)throw Error("worker binding rejected");const d=await workerApi.exchange({source:"WORKER",processEpoch:WEPOCH,cuts:workerJournal.pending()});for(const a of d.acks)if(!workerJournal.acknowledge(a))throw Error("worker ACK");
  return {status:d.status,acks:d.acks.length,factoryCount}
 }
 if(m?.kind==="INSPECT"||m?.kind==="ARCHIVE"){
  if(!source(s,"control.html"))return {status:"CONTROL_DENIED"};
  let outcome=null;if(m.kind==="ARCHIVE")outcome=await coord.archiveOne();
  const x=await root();return {status:"INSPECTED",instance,factoryCount,archiveStatus:outcome?.status??null,archiveCalls,retained:x?.entries?.length??null,floors:x?.floorCount??null,through,entries:x?.entries?.map(e=>({source:e.source,segment:e.segment,closed:e.closed,sequence:e.journal.sequence,summaryCount:e.summaries.length,hasTimeout:e.journal.rows.some(r=>r.stage==="RESOLVED"&&r.outcome==="TIMEOUT"),hasLate:e.journal.rows.some(r=>r.stage==="RAW_CALLBACK"&&r.outcome==="LATE")}))??[]};
 }
 return {status:"UNSUPPORTED"};
}
chrome.runtime.onMessage.addListener((m,s,reply)=>{handle(m,s).then(reply,e=>reply({status:"ERROR",error:String(e.message||e)}));return true});
