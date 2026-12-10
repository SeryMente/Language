
// Additional C09 tests execute the actual patched relay in the pre-existing
// mock Drive harness. No production credentials, network or media.
const RPC_KIND="rpc-journal-v1",RPC_KEY="signalObsRpcCustodyV1";
const rpcFiles=h=>Array.from(h.files.values()).filter(f=>f.appProperties?.siKind===RPC_KIND);
const rpcStorage=h=>({...h.idx.rows.get("obs-rpc-index/v1/root")?.value,watermarks:[...h.idx.rows].filter(([k])=>k.startsWith("obs-rpc-index/v1/epoch/")).map(([,v])=>v.value)});
function rpcFixture(h,r=h.instance()){
 const processEpoch="a".repeat(32),source="WORKER",runtime=r.__fixtureRuntime;
 let t=0;
 const j=runtime.createRotatingRpcJournal({source,processEpoch,clock:()=>t});
 const admit=x=>x.source===source&&x.processEpoch===processEpoch;
 const releaseProof=x=>admit(x)?{source,processEpoch,through:j.health().releasedThrough,basis:"ACKED_PREFIX"}:null;
 const c=r.createRpcCustody({admit,releaseProof,freshInstallId:"f".repeat(32)});
 function record(n=1){
  const k=j.begin({traceRef:n.toString(16).padStart(32,"0"),hop:"VALIDATE",ordinal:1});
  k.mark("RECEIVE");t+=551.4;k.mark("RESPONSE_READY","DENIED");k.close();j.retire();return j.pending().at(-1);
 }
 async function persist(cut,ack=true){
  assert.equal(c.offer(cut).ok,true);const d=await c.drain();assert.equal(d.acks.length,1,JSON.stringify(d));if(ack)assert.equal(j.acknowledge(d.acks[0]),true);return d.acks[0];
 }
 return {j,c,record,persist,admit,releaseProof,r};
}
await check("RPC existing relay actual bytes and private ownership verified before local prune",async()=>{
 const h=harness(),f=rpcFixture(h),cut=f.record();await f.persist(cut);
 const out=await f.c.archiveOne();assert.equal(out.status,"ARCHIVED_READBACK_VERIFIED",JSON.stringify(out));const files=rpcFiles(h);assert.equal(files.length,1);const raw=h.bodies.get(files[0].id);assert.equal(raw,JSON.stringify(cut));assert.equal(sha(raw),out.sha256);assert.ok(h.calls.some(x=>x.url.includes("alt=media")&&x.url.includes(files[0].id)));assert.equal(rpcStorage(h).entries.length,0);assert.equal(rpcStorage(h).watermarks[0].through,1);assert.equal(files[0].parents[0],parent);assert.equal(h.storage.signalObservationSyncState,undefined);
});
await check("RPC unacknowledged source prevents remote I/O",async()=>{
 const h=harness(),f=rpcFixture(h);await f.persist(f.record(),false);assert.equal((await f.c.archiveOne()).status,"NO_RELEASE_PROOF_OR_WATERMARK_CAP");assert.equal(h.calls.length,0);assert.equal(rpcStorage(h).entries.length,1);
});
await check("RPC active or unknown call state prevents all Drive requests",async()=>{
 const h=harness(),f=rpcFixture(h);await f.persist(f.record());h.storage.effectifState={inCall:true};
 assert.equal((await f.c.archiveOne()).status,"ARCHIVE_UNVERIFIED");assert.equal(h.calls.length,0);delete h.storage.effectifState;assert.equal((await f.c.archiveOne()).status,"ARCHIVE_UNVERIFIED");assert.equal(h.calls.length,0);assert.equal(rpcStorage(h).entries.length,1);
});
await check("RPC subject pinned and account switch cannot publish frozen cut",async()=>{
 const h=harness(),f=rpcFixture(h);await f.persist(f.record());h.setDeny(true);assert.equal((await f.c.archiveOne()).status,"ARCHIVE_UNVERIFIED");const prior=h.calls.length;assert.equal(h.storage.siDriveRpcArchiveBindingV1.subject,subject);h.setDeny(false);h.storage.siDriveDeveloperBindingV1.subject="other-subject";assert.equal((await f.c.archiveOne()).status,"ARCHIVE_UNVERIFIED");assert.equal(h.calls.length,prior);assert.equal(rpcStorage(h).entries.length,1);
});
await check("RPC existing matching record recovered after worker restart without duplicate POST",async()=>{
 const h=harness(),f=rpcFixture(h),cut=f.record();await f.persist(cut);h.setDeny(true);assert.equal((await f.c.archiveOne()).status,"ARCHIVE_UNVERIFIED");const p=rpcStorage(h).pendingArchive;assert.ok(p);h.setDeny(false);h.add("fixtureRpcExisting",RPC_KIND,p.logicalId,JSON.parse(JSON.stringify(cut)));const r=h.instance(),c=r.createRpcCustody({admit:f.admit,releaseProof:()=>null});
 const out=await c.archiveOne();assert.equal(out.status,"ARCHIVED_READBACK_VERIFIED",JSON.stringify(out));assert.equal(rpcFiles(h).length,1);assert.equal(h.calls.filter(x=>x.method==="POST").length,0);
});
await check("RPC corrupt remote bytes and duplicate record fail closed",async()=>{
 const h=harness(),f=rpcFixture(h),cut=f.record();await f.persist(cut);h.setDeny(true);await f.c.archiveOne();h.setDeny(false);const p=rpcStorage(h).pendingArchive;h.add("fixtureRpcCorrupt1",RPC_KIND,p.logicalId,JSON.parse(JSON.stringify(cut)));h.setCorrupt("fixtureRpcCorrupt1");
 assert.equal((await f.c.archiveOne()).status,"ARCHIVE_UNVERIFIED");assert.equal(rpcStorage(h).entries.length,1);h.setCorrupt(null);h.add("fixtureRpcDuplicate",RPC_KIND,p.logicalId,JSON.parse(JSON.stringify(cut)));assert.equal((await f.c.archiveOne()).status,"ARCHIVE_UNVERIFIED");assert.equal(rpcStorage(h).entries.length,1);assert.equal(rpcStorage(h).watermarks.length,0);
});
await check("RPC private folder absence does not create a new destination",async()=>{
 const h=harness(),f=rpcFixture(h);await f.persist(f.record());h.files.delete(parent);assert.equal((await f.c.archiveOne()).status,"ARCHIVE_UNVERIFIED");assert.equal(h.calls.filter(x=>x.method==="POST").length,0);assert.equal(rpcStorage(h).entries.length,1);
});
await check("RPC single writer factory rejects duplicate and keeps existing archive state",async()=>{
 const h=harness(),f=rpcFixture(h);assert.throws(()=>f.r.createRpcCustody({admit:()=>true,releaseProof:()=>null}),/rpc-custody-single-writer/);await f.persist(f.record());assert.equal(rpcStorage(h).entries.length,1);
});
await check("RPC new active call stops further remote requests before archival ACK",async()=>{
 const h=harness(),f=rpcFixture(h);await f.persist(f.record());h.setActiveAfter(3);
 assert.equal((await f.c.archiveOne()).status,"ARCHIVE_UNVERIFIED");assert.ok(h.calls.length<=3);assert.equal(rpcStorage(h).entries.length,1);assert.equal(rpcStorage(h).watermarks.length,0);
});
await check("RPC actual relay resumes durable epoch index and rejects oldest archived replay",async()=>{
 const h=harness(),f=rpcFixture(h),x=f.record();await f.persist(x);assert.equal((await f.c.archiveOne()).status,"ARCHIVED_READBACK_VERIFIED");
 const r=h.instance(),c=r.createRpcCustody({admit:f.admit,releaseProof:()=>null});assert.equal(c.offer(x).ok,true);const d=await c.drain();assert.equal(d.denied[0].reason,"ARCHIVED_SEGMENT_REPLAY");assert.equal(d.acks.length,0);assert.equal(rpcStorage(h).floorCount,1);assert.equal(h.storage[RPC_KEY],undefined);
});
await check("RPC real factory does not treat erased metadata as fresh install",async()=>{
 const h=harness(),f=rpcFixture(h);await f.persist(f.record());h.idx.remove("obs-rpc-index/v1/root");const r=h.instance(),c=r.createRpcCustody({admit:f.admit,releaseProof:f.releaseProof});const x=f.record(2);c.offer(x);const d=await c.drain();assert.equal(d.status,"PERSISTENCE_UNVERIFIED");assert.equal(d.acks.length,0);
});
console.log("OBS_R04_C10_DRIVE_CHECKS="+count);
