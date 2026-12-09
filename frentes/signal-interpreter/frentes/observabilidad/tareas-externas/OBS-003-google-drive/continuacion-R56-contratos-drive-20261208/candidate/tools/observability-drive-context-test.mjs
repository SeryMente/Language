import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {createHash,webcrypto} from "node:crypto";
import {constructorContext} from "./observability-model-context-access.mjs";
const sha=s=>createHash("sha256").update(s).digest("hex");
const relay=fs.readFileSync(new URL("../extension/observability-relay.js",import.meta.url),"utf8");
const root="fixtureRoot0001",obs="fixtureObs00001",parent="fixtureEvents01",subject="fixture-subject",email="the.willfreeman@gmail.com";
const batch=(n,t)=>({schema:"signal-interpreter-drive-observation-batch/v3",batchId:"batch-00000000-0000-4000-8000-"+String(n).padStart(12,"0"),trigger:t,events:[{sequence:n,action:"TEST"}]});
function harness(){
 const files=new Map(),bodies=new Map(),storage={siDriveDeveloperBindingV1:{enabled:true,subject,email},effectifState:{inCall:false}},calls=[];
 let serial=0,deny=false,who={sub:subject,email,email_verified:true},incomplete=false,corrupt=null,activeAfter=null;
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
 const chrome={runtime:{getManifest:()=>({version:"0.10.63",oauth2:{client_id:"fixture.apps.googleusercontent.com"}})},storage:{local:{async get(keys){return Object.fromEntries(keys.map(k=>[k,structuredClone(storage[k])]));},async set(values){Object.assign(storage,structuredClone(values));}}},identity:{getAuthToken:async()=>({token:"fixture",grantedScopes:["https://www.googleapis.com/auth/drive.file"]}),removeCachedAuthToken:async()=>{}}};
 function instance(){
  const box={chrome,crypto:webcrypto,TextEncoder,URL,AbortController,setTimeout,clearTimeout,document:{},console,fetch:async(url,opt)=>{try{const x=await request(url,opt);return {ok:true,json:async()=>x,text:async()=>typeof x==="string"?x:JSON.stringify(x)}}catch(e){return {ok:false,status:e.status||403}}}};
  box.self=box;vm.runInNewContext(relay,box);return box.SignalObservabilityRelay;
 }
 const reader=(mode,fileId,digest,confirm=false,sub=subject)=>constructorContext({mode,parent,fileId,digest,subject:sub,confirm,request});
 return {files,bodies,storage,calls,add,m,a,instance,reader,setDeny:x=>deny=x,setWho:x=>who=x,setIncomplete:x=>incomplete=x,setCorrupt:x=>corrupt=x,setActiveAfter:x=>activeAfter=x,reset:()=>delete storage.siDriveHistoryAttemptV1};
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
console.log("OBS_DRIVE_CONTEXT_TESTS="+count+"/14 PASS; MOCK_ONLY; LIVE_DRIVE_CALLS=0");
