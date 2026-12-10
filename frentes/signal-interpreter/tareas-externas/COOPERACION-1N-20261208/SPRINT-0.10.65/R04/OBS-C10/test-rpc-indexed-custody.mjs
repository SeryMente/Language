import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createRotatingRpcJournal} from "./rpc-custody.mjs";
import {createIndexedRpcCustodian,createRpcIndexedAdapter,INDEX_KEYS} from "./rpc-indexed-custody.mjs";
import {fixtureMetadata} from "./fixture-indexed-metadata.mjs";
const hash=x=>createHash("sha256").update(x).digest("hex"),clone=x=>structuredClone(x),fresh="f".repeat(32);
function setup(){
 const meta=fixtureMetadata(),settings={},remote=new Map(),producers=new Map();let fail="",remoteCalls=0;
 const storage={async get(keys){return Object.fromEntries(keys.filter(k=>Object.hasOwn(settings,k)).map(k=>[k,clone(settings[k])]))},async set(x){Object.assign(settings,clone(x))}};
 const params={open:meta.open,storage,keyRange:meta.keyRange,admit:()=>true,
 releaseProof:x=>{const j=producers.get(x.processEpoch);return j?{source:x.source,processEpoch:x.processEpoch,through:j.health().releasedThrough,basis:"ACKED_PREFIX"}:null},
 archive:async (x,m)=>{remoteCalls++;assert.equal(hash(JSON.stringify(x)),m.sha256);const old=remote.get(m.logicalId);if(old)assert.deepEqual(old,x);else remote.set(m.logicalId,clone(x));if(fail==="commit")meta.abortNextCommit();if(fail==="network")throw Error("network");return {verified:true,logicalId:m.logicalId,sha256:m.sha256,fileId:"fixture-file"}}};
 const c=(initialize=false)=>createIndexedRpcCustodian({...params,...(initialize?{freshInstallId:fresh}:{})});
 function record(n,source="WORKER",j=null){
  const processEpoch=n.toString(16).padStart(32,"0");let t=0;j=j||createRotatingRpcJournal({source,processEpoch,clock:()=>t});
  producers.set(processEpoch,j);const h=j.begin({traceRef:n.toString(16).padStart(32,"0"),hop:"VALIDATE",ordinal:j.health().releasedThrough+1});assert.ok(h);h.mark(source==="WORKER"?"RECEIVE":"BEGIN","UNKNOWN",source==="WORKER"?null:400);t=551.4;if(source==="WORKER")h.mark("RESPONSE_READY","DENIED");h.close();j.retire();return {j,x:j.pending().at(-1)};
 }
 async function persist(c,f,ack=true){assert.equal(c.offer(f.x).ok,true);const r=await c.drain();assert.equal(r.acks.length,1,JSON.stringify(r));if(ack)assert.equal(f.j.acknowledge(r.acks[0]),true);return r}
 const root=()=>clone(meta.rows.get(INDEX_KEYS.ROOT)?.value),floors=()=>[...meta.rows].filter(([k])=>k.startsWith(INDEX_KEYS.PREFIX));
 return {meta,settings,storage,remote,params,c,record,persist,root,floors,fail:x=>{fail=x},remoteCalls:()=>remoteCalls};
}
test("absence without explicit fresh-install authority cannot create ledger",async()=>{
 const f=setup(),c=f.c();c.offer(f.record(1).x);const r=await c.drain();assert.equal(r.status,"PERSISTENCE_UNVERIFIED");assert.equal(f.meta.rows.size,0);assert.equal(Object.keys(f.settings).length,0);
});
test("one-time fresh install and exact recovery in a new worker",async()=>{
 const f=setup();let c=f.c(true);await f.persist(c,f.record(1));assert.equal(f.root().entries.length,1);assert.equal(f.root().floorCount,0);assert.deepEqual(Object.keys(f.settings),[INDEX_KEYS.ANCHOR]);
 c=f.c();const r=await c.archiveOne();assert.equal(r.status,"ARCHIVED_READBACK_VERIFIED",JSON.stringify(r));assert.equal(f.root().entries.length,0);assert.equal(f.root().floorCount,1);assert.equal(f.floors().length,1);
});
test("70 archived epochs preserve old floor with small hot lookup on restart",async()=>{
 const f=setup();let c=f.c(true),first;
 for(let n=1;n<=70;n++){const a=f.record(n);if(n===1)first=a;await f.persist(c,a);const r=await c.archiveOne();assert.equal(r.status,"ARCHIVED_READBACK_VERIFIED",n+JSON.stringify(r));}
 assert.equal(f.root().floorCount,70);assert.equal(f.floors().length,70);assert.equal(f.root().entries.length,0);assert.ok(f.meta.stats.maxReads<=25);
 c=f.c();c.offer(first.x);const r=await c.drain();assert.equal(r.denied[0].reason,"ARCHIVED_SEGMENT_REPLAY");assert.equal(r.acks.length,0);assert.equal(f.remote.size,70);
});
test("archive contiguous segments advances only one epoch record",async()=>{
 const f=setup(),c=f.c(true);const a=f.record(1);await f.persist(c,a);await c.archiveOne();const b=f.record(1,"WORKER",a.j);await f.persist(c,b);const r=await c.archiveOne();assert.equal(r.through,2);assert.equal(f.root().floorCount,1);assert.equal(f.floors()[0][1].value.through,2);
});
test("lost root cannot be treated as fresh when anchor persists",async()=>{
 const f=setup();let c=f.c(true);await f.persist(c,f.record(1));f.meta.remove(INDEX_KEYS.ROOT);c=f.c(true);c.offer(f.record(2).x);assert.equal((await c.drain()).status,"PERSISTENCE_UNVERIFIED");assert.equal(f.root(),undefined);assert.ok(f.settings[INDEX_KEYS.ANCHOR]);
});
test("missing cold record fails count check, no replay admission",async()=>{
 const f=setup();let c=f.c(true);const a=f.record(1);await f.persist(c,a);await c.archiveOne();f.meta.remove(f.floors()[0][0]);c=f.c();c.offer(a.x);const r=await c.drain();assert.equal(r.status,"PERSISTENCE_UNVERIFIED");assert.equal(r.acks.length,0);assert.equal(f.root().floorCount,1);assert.equal(f.root().entries.length,0);
});
test("anchor change within a worker blocks writes",async()=>{
 const f=setup(),c=f.c(true);await f.persist(c,f.record(1));delete f.settings[INDEX_KEYS.ANCHOR];c.offer(f.record(2).x);assert.equal((await c.drain()).status,"PERSISTENCE_UNVERIFIED");assert.equal(f.root().entries.length,1);
});
test("old storage.local schema cannot silently migrate/reset",async()=>{
 const f=setup();f.settings[INDEX_KEYS.LEGACY]={schema:"si-obs-rpc-custody/v2",entries:[]};const c=f.c(true);c.offer(f.record(1).x);assert.equal((await c.drain()).status,"PERSISTENCE_UNVERIFIED");assert.equal(f.meta.rows.size,0);assert.ok(f.settings[INDEX_KEYS.LEGACY]);
});
test("atomic archive commit abort leaves frozen cut and no floor; restart deduplicates",async()=>{
 const f=setup();let c=f.c(true);await f.persist(c,f.record(1));f.fail("commit");let r=await c.archiveOne();assert.equal(r.status,"ARCHIVE_UNVERIFIED");assert.ok(f.root().pendingArchive);assert.equal(f.root().entries.length,1);assert.equal(f.floors().length,0);assert.equal(f.remote.size,1);
 f.fail("");c=f.c();r=await c.archiveOne();assert.equal(r.status,"ARCHIVED_READBACK_VERIFIED",JSON.stringify(r));assert.equal(f.root().entries.length,0);assert.equal(f.root().floorCount,1);assert.equal(f.floors().length,1);assert.equal(f.remote.size,1);
});
test("quota-like local transaction abort produces no ACK or partial write",async()=>{
 const f=setup(),c=f.c(true);await f.persist(c,f.record(1));f.meta.abortNextCommit();const a=f.record(2);c.offer(a.x);const r=await c.drain();assert.equal(r.status,"PERSISTENCE_UNVERIFIED");assert.equal(r.acks.length,0);assert.equal(f.root().entries.length,1);assert.equal((await c.drain()).acks.length,1);
});
test("failed genesis after anchor does not silently reinitialize",async()=>{
 const f=setup();f.meta.abortNextCommit();let c=f.c(true);c.offer(f.record(1).x);assert.equal((await c.drain()).status,"PERSISTENCE_UNVERIFIED");assert.ok(f.settings[INDEX_KEYS.ANCHOR]);assert.equal(f.root(),undefined);
 c=f.c(true);c.offer(f.record(1).x);assert.equal((await c.drain()).status,"PERSISTENCE_UNVERIFIED");assert.equal(f.root(),undefined);
});
test("stale independent adapter snapshot rejected by compare-and-swap",async()=>{
 const f=setup(),a=createRpcIndexedAdapter({...f.params,freshInstallId:fresh}),b=createRpcIndexedAdapter(f.params);
 const first=f.record(1),second=f.record(2),x=await a.load([first.x]),y=await b.load([second.x]);x.entries.push(first.x);y.entries.push(second.x);
 await a.save(x);await assert.rejects(()=>b.save(y),/root-compare-and-swap/);assert.equal(f.root().entries.length,1);assert.equal(f.root().entries[0].processEpoch,first.x.processEpoch);
});
test("corrupt floor receipt fails closed",async()=>{
 const f=setup();let c=f.c(true);const a=f.record(1);await f.persist(c,a);await c.archiveOne();const [k,row]=f.floors()[0];row.value.receipt.sha256="broken";f.meta.overwrite(k,row);c=f.c();c.offer(a.x);assert.equal((await c.drain()).status,"PERSISTENCE_UNVERIFIED");
});
test("all stores removed cannot be reinitialized on normal restart",async()=>{
 const f=setup();let c=f.c(true);await f.persist(c,f.record(1));f.meta.clear();delete f.settings[INDEX_KEYS.ANCHOR];c=f.c();c.offer(f.record(2).x);assert.equal((await c.drain()).status,"PERSISTENCE_UNVERIFIED");assert.equal(f.meta.rows.size,0);
});
