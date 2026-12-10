// OBS C10: cold, per-epoch archive index in existing telemetry metadata.
// No DB upgrade, listener, timer, network, permission, or platform operation.
// One authenticated worker writer. All changes share one IDB transaction.
import {createRpcCustodian,projectRpcCut} from "./rpc-custody.mjs";
const ROOT="obs-rpc-index/v1/root",PREFIX="obs-rpc-index/v1/epoch/",ANCHOR="signalObsRpcIndexAnchorV1",LEGACY="signalObsRpcCustodyV1";
const SCHEMA="si-obs-rpc-index-root/v1",LEDGER="si-obs-rpc-custody/v2",MAX=Number.MAX_SAFE_INTEGER;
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
export function createRpcIndexedAdapter({open,storage,keyRange,freshInstallId}={}){
 if(typeof open!=="function"||!storage||typeof storage.get!=="function"||typeof storage.set!=="function"||typeof keyRange?.bound!=="function"||(freshInstallId!==undefined&&!hex(freshInstallId)))throw Error("missing-index-context");
 const range=keyRange.bound(PREFIX,PREFIX+"\uffff");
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
  const a=data[ANCHOR];if(!a||a.schema!==1||!hex(a.instance)||Object.keys(a).length!==2)throw Error("invalid-anchor");return a;
 }
 async function readRoot(){
  return transaction("readonly",async s=>({root:value(await request(s.get(ROOT)),ROOT),count:await request(s.count(range))}));
 }
 async function init(){
  if(poisoned)throw Error("index-context-poisoned");
  if(instance)return instance;
  if(initializing)return initializing;
  initializing=(async()=>{
   const a=await readAnchor(),{root,count}=await readRoot();
   if(a===null&&root===undefined&&count===0){
    // Fresh install is an explicit external authority, not inferred from absence.
    // Anchor first: interruption before root creation denies future initialization.
    if(!freshInstallId)throw Error("fresh-install-not-authorized");
    const anchor={schema:1,instance:freshInstallId};await storage.set({[ANCHOR]:anchor});
    if(!eq(await readAnchor(),anchor))throw Error("anchor-readback");
    await transaction("readwrite",async s=>{
     if(await request(s.get(ROOT))!==undefined||await request(s.count(range))!==0)throw Error("genesis-conflict");
     await request(s.add({key:ROOT,value:{schema:SCHEMA,instance:anchor.instance,revision:0,floorCount:0,entries:[],pendingArchive:null}}));
    });
    const b=await readRoot();if(!rootValid(b.root,anchor.instance)||b.count!==0||b.root.revision!==0)throw Error("genesis-readback");
    instance=anchor.instance;return instance;
   }
   if(!a||!rootValid(root,a.instance)||count!==root.floorCount)throw Error("index-anchor-or-count-mismatch");
   instance=a.instance;return instance;
  })();
  try{return await initializing}catch(e){poisoned=true;throw e}finally{initializing=null}
 }
 async function checkRoot(s){
  const r=value(await request(s.get(ROOT)),ROOT),count=await request(s.count(range));
  if(!rootValid(r,instance)||count!==r.floorCount)throw Error("index-root-or-count-mismatch");return r;
 }
 async function readFloor(s,k){
  const row=value(await request(s.get(PREFIX+k)),PREFIX+k);
  if(row!==undefined&&!floorValid(row,k))throw Error("invalid-epoch-floor");
  return row??null;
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
   for(const [k,w] of changed)await request(s.put({key:PREFIX+k,value:w}));
   await request(s.put({key:ROOT,value:nextRoot}));
   if(await request(s.count(range))!==nextRoot.floorCount)throw Error("floor-count-after-write");
  });
  // Read-back includes the just archived group even if it has no hot cut.
  scope=[...after.keys(),...scope.filter(k=>!after.has(k))];snapshot=null;
 }
 return Object.freeze({load,save});
}
export function createIndexedRpcCustodian({open,storage,keyRange,freshInstallId,admit,releaseProof,archive}={}){
 const adapter=createRpcIndexedAdapter({open,storage,keyRange,freshInstallId});
 return createRpcCustodian({...adapter,admit,releaseProof,archive});
}
export const INDEX_KEYS=Object.freeze({ROOT,PREFIX,ANCHOR,LEGACY});
