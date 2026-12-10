import {fixtureMetadata} from "./fixture-indexed-metadata.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {createHash,webcrypto} from "node:crypto";
import {constructorContext} from "./observability-model-context-access.mjs";
const sha=s=>createHash("sha256").update(s).digest("hex");
const relay=fs.readFileSync(new URL("../extension/obs-rpc-runtime.js",import.meta.url),"utf8")+"\n"+fs.readFileSync(new URL("../extension/observability-relay.js",import.meta.url),"utf8");
const root="fixtureRoot0001",obs="fixtureObs00001",parent="fixtureEvents01",subject="fixture-subject",email="the.willfreeman@gmail.com";
const batch=(n,t)=>({schema:"signal-interpreter-drive-observation-batch/v3",batchId:"batch-00000000-0000-4000-8000-"+String(n).padStart(12,"0"),trigger:t,events:[{sequence:n,action:"TEST"}]});
function harness(){
 const idx=fixtureMetadata();const metadata=new Map(),legacyRows=[]; const files=new Map(),bodies=new Map(),storage={siDriveDeveloperBindingV1:{enabled:true,subject,email},effectifState:{inCall:false}},calls=[];
 let serial=0,deny=false,who={sub:subject,email,email_verified:true},incomplete=false,corrupt=null,activeAfter=null,rpcMutation=null;
 const folder=(id,kind,p)=>files.set(id,{id,mimeType:"application/vnd.google-apps.folder",ownedByMe:true,shared:false,trashed:false,parents:p?[p]:[],appProperties:{siFolder:kind}});
 folder(root,"root-v1");folder(obs,"observability-v1",root);folder(parent,"events-v1",obs);
 function add(id,kind,logicalId,body,createdTime="2026-12-08T12:00:00.000Z"){
  const raw=JSON.stringify(body);bodies.set(id,raw);files.set(id,{id,mimeType:"application/json",ownedByMe:true,shared:false,trashed:false,parents:[parent],appProperties:{siKind:kind,logicalId},createdTime,sha256Checksum:sha(raw),size:String(Buffer.byteLength(raw))});return files.get(id);
 }
 const m=add("fixtureManual01","observation-v1",batch(1,"manual").batchId,batch(1,"manual"),"2026-12-08T12:00:00.000Z");
 const a=add("fixtureAuto0001","observation-v1",batch(2,"scheduled").batchId,batch(2,"scheduled"),"2026-12-08T12:01:00.000Z");
 function list(q,size,token){
  const val=k=>q.match(new RegExp("key='"+k+"' and value='([^']+)'"))?.[1];
  const p=q.match(/'([^']+)' in parents/)?.[1],kind=val("siKind"),fold=val("siFolder"),logical=val("logicalId");
  let v=[...files.values()].filter(x=>!x.trashed&&(!p||x.parents.includes(p))&&(!kind||x.appProperties.siKind===kind)&&(!fold||x.appProperties.siFolder===fold)&&(!logical||x.appProperties.logicalId===logical));
  v.sort((a,b)=>String(b.createdTime||"").localeCompare(String(a.createdTime||"")));
  const start=Number(token)||0;return {files:structuredClone(v.slice(start,start+size)),incompleteSearch:incomplete,nextPageToken:start+size<v.length?String(start+size):undefined};
 }
 async function request(url,opt={}){
  calls.push({url,method:opt.method||"GET"});if(deny)throw Error("fixture denied");
  if(activeAfter!==null&&calls.length>=activeAfter)storage.effectifState={inCall:true};
  const u=new URL(url);
  if(u.hostname==="openidconnect.googleapis.com")return structuredClone(who);
  if(u.pathname.endsWith("/generateIds"))return {ids:["fixtureGenerated"+String(++serial).padStart(4,"0")]};
  if(u.hostname==="www.googleapis.com"&&u.pathname==="/upload/drive/v3/files"){
   const boundary=opt.headers["Content-Type"].split("boundary=")[1],parts=opt.body.split("--"+boundary),md=JSON.parse(parts[1].split("\r\n\r\n")[1].trim()),raw=parts[2].split("\r\n\r\n")[1].trim();const body=JSON.parse(raw);
   add(md.id,md.appProperties.siKind,md.appProperties.logicalId,body,"2026-12-08T12:02:"+String(serial).padStart(2,"0")+".000Z");return {id:md.id};
  }
  if(u.pathname==="/drive/v3/files")return list(u.searchParams.get("q")||"",Number(u.searchParams.get("pageSize"))||100,u.searchParams.get("pageToken"));
  const id=decodeURIComponent(u.pathname.split("/").at(-1));if(!files.has(id)){const e=Error("fixture missing");e.status=404;throw e;}
  if(u.searchParams.get("alt")==="media")return id===corrupt?bodies.get(id)+" ":bodies.get(id);
  return structuredClone(files.get(id));
 }
 const chrome={runtime:{getManifest:()=>({version:"0.10.63",oauth2:{client_id:"fixture.apps.googleusercontent.com"}})},storage:{local:{async get(keys){return Object.fromEntries(keys.filter(k=>Object.hasOwn(storage,k)).map(k=>[k,structuredClone(["signalObsRpcIndexAnchorV1","siDriveRpcArchiveBindingV1","siDriveRpcArchiveRecordV1"].includes(k)&&storage[k]&&typeof storage[k]==="object"?Object.fromEntries(Object.entries(storage[k]).reverse()):storage[k])]));},async set(values){Object.assign(storage,structuredClone(values));if(rpcMutation==="bind"&&values.siDriveRpcArchiveBindingV1)storage.siDriveRpcArchiveBindingV1.subject="changed-fixture-subject";if(rpcMutation==="receipt"&&values.siDriveRpcArchiveRecordV1?.verified===true)storage.siDriveRpcArchiveRecordV1.sha256="0".repeat(64);}}},identity:{getAuthToken:async()=>({token:"fixture",grantedScopes:["https://www.googleapis.com/auth/drive.file"]}),removeCachedAuthToken:async()=>{}}};
 function instance(){
  const box={chrome,crypto:webcrypto,TextEncoder,structuredClone,IDBKeyRange:idx.keyRange,URL,AbortController,setTimeout,clearTimeout,document:{},console,KhoraTelemetryDB:{open:idx.open,async getMetadata(k){return structuredClone(metadata.get(k)||null)},async putMetadata(k,v){metadata.set(k,structuredClone(v))},async getLegacyRingCustodyPage(after,limit,excluded=[]){const rows=legacyRows.filter(x=>x.sequence>after&&!excluded.includes(x.sequence));return {schema:1,count:legacyRows.length,rows:structuredClone(rows.slice(0,limit)),complete:rows.length<=limit}}},SignalObservationSync:{safeEvent(e){return structuredClone(e)}},fetch:async(url,opt)=>{try{const x=await request(url,opt);return {ok:true,json:async()=>x,text:async()=>typeof x==="string"?x:JSON.stringify(x)}}catch(e){return {ok:false,status:e.status||403}}}};
  box.self=box;vm.runInNewContext(relay,box);Object.defineProperty(box.SignalObservabilityRelay,"__fixtureRuntime",{value:box.SignalObsRpcRuntime});return box.SignalObservabilityRelay;
 }
 const reader=(mode,fileId,digest,confirm=false,sub=subject)=>constructorContext({mode,parent,fileId,digest,subject:sub,confirm,request});
 return {idx,files,bodies,storage,calls,metadata,legacyRows,add,m,a,instance,reader,setRpcMutation:x=>rpcMutation=x,setDeny:x=>deny=x,setWho:x=>who=x,setIncomplete:x=>incomplete=x,setCorrupt:x=>corrupt=x,setActiveAfter:x=>activeAfter=x,reset:()=>delete storage.siDriveHistoryAttemptV1};
}
let count=0;
async function check(name,fn){await fn();count++;console.log("PASS "+name);}
await check("fresh install recovers both remote publication kinds; status reads no network",async()=>{const h=harness(),r=h.instance();const n=h.calls.length;assert.equal((await r.getStatus()).publishHistory.lastManualPublishAt,null);assert.equal(h.calls.length,n);assert.equal((await r.refreshHistory()).ok,true);const s=await r.getStatus();assert.equal(s.publishHistory.lastManualPublishAt,h.m.createdTime);assert.equal(s.publishHistory.lastAutomaticPublishAt,h.a.createdTime);assert.equal(s.modelContextAccess,null);const prior=h.calls.length;await r.getStatus();assert.equal(h.calls.length,prior);});
await check("fresh-worker cursor and bounded pagination preserve prior verified type",async()=>{const h=harness();for(let i=3;i<=8;i++){const b=batch(i,"scheduled");h.add("fixtureExtra"+String(i).padStart(4,"0"),"observation-v1",b.batchId,b,"2026-12-08T13:00:0"+i+".000Z");}let r=h.instance();assert.equal((await r.refreshHistory()).ok,true);assert.equal((await r.getStatus()).publishHistory.lastManualPublishAt,null);assert.equal((await r.getStatus()).publishHistory.status,"PARTIAL_SCAN");h.reset();r=h.instance();assert.equal((await r.refreshHistory()).ok,true);assert.equal((await r.getStatus()).publishHistory.lastManualPublishAt,h.m.createdTime);});
await check("cadence persists across worker restarts",async()=>{const h=harness();await h.instance().refreshHistory();const n=h.calls.length;assert.equal((await h.instance().refreshHistory()).deferred,"bounded-cadence");assert.equal(h.calls.length,n);});
await check("active and unknown call state cause zero I/O",async()=>{const h=harness();h.storage.effectifState={inCall:true};assert.equal((await h.instance().refreshHistory()).ok,false);delete h.storage.effectifState;assert.equal((await h.instance().refreshHistory()).ok,false);assert.equal(h.calls.length,0);});
await check("call transition aborts recovery before next source request",async()=>{const h=harness();h.setActiveAfter(3);assert.equal((await h.instance().refreshHistory()).ok,false);assert.ok(h.calls.length<=3);});
await check("other subject or disabled account cannot expose cache",async()=>{const h=harness();let r=h.instance();await r.refreshHistory();h.storage.siDriveDeveloperBindingV1={enabled:true,subject:"different",email};assert.equal((await r.getStatus()).publishHistory.lastManualPublishAt,null);h.storage.siDriveDeveloperBindingV1={enabled:false,subject,email};assert.equal((await r.getStatus()).publishHistory.lastAutomaticPublishAt,null);});
await check("incomplete list and altered remote bytes fail closed",async()=>{const h=harness();h.setIncomplete(true);assert.equal((await h.instance().refreshHistory()).ok,false);h.setIncomplete(false);h.reset();h.setCorrupt(h.a.id);assert.equal((await h.instance().refreshHistory()).ok,false);assert.equal((await h.instance().getStatus()).publishHistory.lastAutomaticPublishAt,null);});
await check("unknown trigger is not mislabeled automatic",async()=>{const h=harness();const x=batch(3,"unrecognized");h.add("fixtureUnknown01","observation-v1",x.batchId,x,"2026-12-08T13:01:00.000Z");await h.instance().refreshHistory();const s=await h.instance().getStatus();assert.equal(s.publishHistory.lastAutomaticPublishAt,h.a.createdTime);assert.equal(s.publishHistory.status,"PARTIAL_SCAN");});
await check("actual byte read creates proof but no model access until explicit ack",async()=>{const h=harness();const x=await h.reader("read",h.m.id,h.m.sha256Checksum);assert.equal(x.status,"VERIFIED_CONTEXT_READ_AWAITING_ACK");assert.equal(x.context.batchId,h.m.appProperties.logicalId);await h.instance().refreshHistory();assert.equal((await h.instance().getStatus()).modelContextAccess,null);await assert.rejects(h.reader("ack",x.readReceipt.fileId,x.readReceipt.sha256),/explicit-model-read-ack/);const y=await h.reader("ack",x.readReceipt.fileId,x.readReceipt.sha256,true);assert.equal(y.status,"MODEL_CONTEXT_ACCESS_RECORDED");h.reset();await h.instance().refreshHistory();const z=await h.instance().getStatus();assert.equal(z.modelContextAccess.sourceBatchId,h.m.appProperties.logicalId);assert.equal(z.modelContextAccess.verified,true);const again=await h.reader("ack",x.readReceipt.fileId,x.readReceipt.sha256,true);assert.equal(again.receipt.fileId,y.receipt.fileId);});
await check("wrong subject, source hash, shared file deny reader before receipt",async()=>{const h=harness();await assert.rejects(h.reader("read",h.m.id,h.m.sha256Checksum,false,"another"),/developer-subject/);await assert.rejects(h.reader("read",h.m.id,"0".repeat(64)),/source-metadata/);h.files.get(h.m.id).shared=true;await assert.rejects(h.reader("read",h.m.id,h.m.sha256Checksum),/source-metadata/);assert.equal(h.calls.filter(x=>x.method==="POST").length,0);});
await check("tampered read proof and source deny ack and status",async()=>{const h=harness(),x=await h.reader("read",h.m.id,h.m.sha256Checksum);h.setCorrupt(x.readReceipt.fileId);await assert.rejects(h.reader("ack",x.readReceipt.fileId,x.readReceipt.sha256,true),/source-content/);h.setCorrupt(null);await h.reader("ack",x.readReceipt.fileId,x.readReceipt.sha256,true);h.setCorrupt(h.m.id);await h.instance().refreshHistory();assert.equal((await h.instance().getStatus()).modelContextAccess,null);});
await check("forged ack without read proof and duplicate logical receipt cannot certify",async()=>{const h=harness(),x=await h.reader("read",h.m.id,h.m.sha256Checksum),y=await h.reader("ack",x.readReceipt.fileId,x.readReceipt.sha256,true);const f=h.files.get(y.receipt.fileId),b=JSON.parse(h.bodies.get(f.id));h.add("fixtureDuplicate01",f.appProperties.siKind,f.appProperties.logicalId,b,"2026-12-08T15:00:00.000Z");await h.instance().refreshHistory();assert.equal((await h.instance().getStatus()).modelContextAccess,null);h.files.delete("fixtureDuplicate01");h.files.delete(x.readReceipt.fileId);h.reset();await h.instance().refreshHistory();assert.equal((await h.instance().getStatus()).modelContextAccess,null);});
await check("exact manual and critical uploads create two verified immediate publication receipts",async()=>{
 const h=harness(),r=h.instance();
 for(const [n,trigger] of [[31,"manual"],[32,"critical"]]){
  const b=batch(n,trigger);
  const result=await r.uploadBatch({...b,schema:"signal-interpreter-observation-batch/v1",createdAt:"2026-12-08T11:59:00.000Z"});
  assert.equal(result.verified,true);assert.equal(result.batchId,b.batchId);
  const s=await r.getStatus(),kind=trigger==="manual"?"manual":"automatic";
  assert.equal(s.publishHistory[kind].batchId,b.batchId);
  assert.equal(s.publishHistory[kind].at,h.files.get(result.fileId).createdTime);
 }
 const status=await r.getStatus();assert.ok(status.publishHistory.lastManualPublishAt&&status.publishHistory.lastAutomaticPublishAt);
});
await check("revoked or unverified remote history does not promote stale local receipt",async()=>{
 const h=harness(),r=h.instance(),b=batch(33,"manual");
 const v=await r.uploadBatch({...b,schema:"signal-interpreter-observation-batch/v1",createdAt:"2026-12-08T11:59:00.000Z"});
 assert.equal((await r.getStatus()).publishHistory.manual.batchId,b.batchId);
 h.files.get(v.fileId).shared=true;h.reset();assert.equal((await r.refreshHistory()).ok,false);
 assert.equal((await r.getStatus()).publishHistory.lastManualPublishAt,null);
});

const legacyKey="legacy-ring-custody/v1/export",kind="legacy-ring-custody-v1";
function addLegacy(h,n=23989){
 const e={id:"fixture-event-"+n,sequence:n,timestamp:"2026-12-09T15:49:08.000Z",action:"INCOMING_RING_SIGNAL",level:"info",payload:{attemptId:"fixture-attempt",text:"RAW_PRIVATE_FIXTURE_TEXT",apiKey:"RAW_PRIVATE_FIXTURE_KEY",audio:"RAW_PRIVATE_FIXTURE_AUDIO"}};
 const eventJson=JSON.stringify(e);h.legacyRows.push({schema:1,sequence:n,eventJson,bytes:Buffer.byteLength(eventJson),disposition:"MISSING_PRIMARY",remoteMembership:"UNKNOWN"});}
const archives=h=>Array.from(h.files.values()).filter(f=>f.appProperties?.siKind===kind);
await check("legacy projection in Drive separate from live receipts, no raw data or ACK mutation",async()=>{
 const h=harness();addLegacy(h);addLegacy(h,23990);h.storage.signalObservationSyncState={ackedSequence:24488};const r=h.instance();
 const x=await r.syncLegacyRingCustody();assert.equal(x.verified,true,JSON.stringify(x));assert.equal(x.archived,2);assert.equal(archives(h).length,1);
 const body=h.bodies.get(archives(h)[0].id),v=JSON.parse(body);assert.equal(v.remoteMembership,"UNKNOWN");assert.deepEqual(v.sourceSequences,[23989,23990]);assert.ok(!body.includes("RAW_PRIVATE_FIXTURE"));assert.ok(!body.includes("fixture-attempt"));assert.equal(h.storage.signalObservationSyncState.ackedSequence,24488);assert.equal(h.legacyRows.length,2);assert.equal(h.metadata.get(legacyKey).pending,null);
 const before=h.calls.length;assert.equal((await h.instance().syncLegacyRingCustody()).skipped,"clean");assert.equal(h.calls.length,before);
});
await check("failed upload retains frozen bytes, restart retries identical projection",async()=>{
 const h=harness();addLegacy(h);h.setDeny(true);const first=await h.instance().syncLegacyRingCustody();assert.equal(first.ok,false);const p=h.metadata.get(legacyKey).pending;assert.ok(p.body);h.setDeny(false);
 const x=await h.instance().syncLegacyRingCustody();assert.equal(x.verified,true,JSON.stringify(x));assert.equal(h.bodies.get(archives(h)[0].id),p.body);assert.equal(h.metadata.get(legacyKey).receipts[0].sha256,p.sha256);
});
await check("active or unknown call, disabled binding cause no archive requests",async()=>{
 const h=harness();addLegacy(h);h.storage.effectifState={inCall:true};assert.equal((await h.instance().syncLegacyRingCustody()).ok,false);delete h.storage.effectifState;assert.equal((await h.instance().syncLegacyRingCustody()).ok,false);h.storage.effectifState={inCall:false};h.storage.siDriveDeveloperBindingV1.enabled=false;assert.equal((await h.instance().syncLegacyRingCustody()).ok,false);assert.equal(h.calls.length,0);assert.equal(h.metadata.size,0);
});
await check("account change cannot publish frozen legacy custody",async()=>{
 const h=harness();addLegacy(h);h.setDeny(true);await h.instance().syncLegacyRingCustody();h.setDeny(false);h.storage.siDriveDeveloperBindingV1.subject="other";const before=h.calls.length;assert.equal((await h.instance().syncLegacyRingCustody()).ok,false);assert.equal(h.calls.length,before);assert.equal(archives(h).length,0);
});
await check("preexisting matching remote archive recovers without duplicate POST",async()=>{
 const h=harness();addLegacy(h);h.setDeny(true);await h.instance().syncLegacyRingCustody();h.setDeny(false);const p=h.metadata.get(legacyKey).pending;h.add("fixtureLegacyExisting",kind,p.archiveId,JSON.parse(p.body));const x=await h.instance().syncLegacyRingCustody();assert.equal(x.verified,true,JSON.stringify(x));assert.equal(archives(h).length,1);assert.equal(h.calls.filter(x=>x.method==="POST").length,0);
});
await check("conflicting and duplicated legacy records remain unverified",async()=>{
 const h=harness();addLegacy(h);h.setDeny(true);await h.instance().syncLegacyRingCustody();h.setDeny(false);const p=h.metadata.get(legacyKey).pending;const b=JSON.parse(p.body);h.add("fixtureLegacyConflict",kind,p.archiveId,{...b,remoteMembership:"FORGED"});assert.equal((await h.instance().syncLegacyRingCustody()).ok,false);assert.equal(h.metadata.get(legacyKey).receipts.length,0);h.files.delete("fixtureLegacyConflict");h.add("fixtureLegacyDuplicate1",kind,p.archiveId,b);h.add("fixtureLegacyDuplicate2",kind,p.archiveId,b);assert.equal((await h.instance().syncLegacyRingCustody()).ok,false);assert.ok(h.metadata.get(legacyKey).pending);assert.equal(h.metadata.get(legacyKey).receipts.length,0);
});
await check("corrupted remote media cannot certify archive",async()=>{
 const h=harness();addLegacy(h);h.setDeny(true);await h.instance().syncLegacyRingCustody();h.setDeny(false);const p=h.metadata.get(legacyKey).pending;h.add("fixtureLegacyCorrupt",kind,p.archiveId,JSON.parse(p.body));h.setCorrupt("fixtureLegacyCorrupt");assert.equal((await h.instance().syncLegacyRingCustody()).ok,false);assert.equal(h.metadata.get(legacyKey).receipts.length,0);
});
await check("bounded 25 rows per cycle and exact receipt sets",async()=>{
 const h=harness();for(let i=0;i<26;i++)addLegacy(h,23989+i);
 assert.equal((await h.instance().syncLegacyRingCustody()).archived,25);assert.equal((await h.instance().syncLegacyRingCustody()).archived,26);assert.equal((await h.instance().syncLegacyRingCustody()).skipped,"clean");assert.deepEqual(h.metadata.get(legacyKey).receipts.map(x=>x.sequences.length),[25,1]);assert.equal(archives(h).length,2);assert.equal(h.legacyRows.length,26);
});
console.log("OBS_DRIVE_CONTEXT_TESTS="+count+"/22 PASS; MOCK_ONLY; LIVE_DRIVE_CALLS=0");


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

await check("RPC binding readback mismatch blocks remote publication",async()=>{const h=harness(),f=rpcFixture(h);await f.persist(f.record());h.setRpcMutation("bind");const r=await f.c.archiveOne();assert.equal(r.status,"ARCHIVE_UNVERIFIED");assert.equal(rpcFiles(h).length,0);assert.equal(rpcStorage(h).entries.length,1);assert.equal(rpcStorage(h).watermarks.length,0);});
await check("RPC receipt readback mismatch preserves local cut and frozen intent",async()=>{const h=harness(),f=rpcFixture(h);await f.persist(f.record());h.setRpcMutation("receipt");const r=await f.c.archiveOne();assert.equal(r.status,"ARCHIVE_UNVERIFIED");assert.equal(rpcFiles(h).length,1);assert.equal(rpcStorage(h).entries.length,1);assert.equal(rpcStorage(h).watermarks.length,0);assert.ok(rpcStorage(h).pendingArchive);});
console.log("OBS_R04_C11_R02_DRIVE_CHECKS="+count+"; MOCK_ONLY");
