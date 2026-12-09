import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from "node:fs";
import {createHash} from "node:crypto";
import {fileURLToPath,pathToFileURL} from "node:url";
import path from "node:path";
import vm from "node:vm";
import {createOwnerSignals,projectOwnerSignals,CONTRACT} from "./owner-signals.mjs";
const dir=path.dirname(fileURLToPath(import.meta.url));
const hash=(b)=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
function exact(name,sha){
 let b=readFileSync(path.join(dir,name));assert.equal(hash(b),sha,name+" exact git identity");return b.toString("utf8");
}
const src=exact("TRA-EXACT-session-view-owner.mjs","1c40c725cc3d3bc73268455332dbab7a60ef27cc");
const ctl=exact("TRA-EXACT-live-controller.mjs","d8fc1a188f68b997c4f42bdb3cababa0419bd735");
const {createOpiViewOwner}=await import("./TRA-EXACT-session-view-owner.mjs");
const health=(stage="ACTIVE",extra={})=>({schema:"si-tra-health/v1",stage,reasonCode:null,availability:"AVAILABLE",view:"EMBEBIDO",...extra});
const tech=(stage="ACTIVE",reasonCode=null)=>({stage,reasonCode});
function fixture(){let t=1000,c={authorized:true,epoch:{}};const a=createOwnerSignals({readContext:()=>c,clock:()=>t});return {a,c,b:a.bind(),setTime:v=>{t=v},now:()=>t};}
test("no context, no callbacks",()=>{assert.equal(createOwnerSignals({readContext:()=>null,clock:()=>0}).bind(),null)});
test("latest callback and cumulative typed counters",()=>{const f=fixture();f.b.onTechnicalState(tech("RELAY_REQUEST"));f.setTime(1100);f.b.onTechnicalState(tech("RELAY_RESPONSE"));f.setTime(1200);const v=f.b.snapshot();assert.equal(v.technical.latest.ageMs,100);assert.equal(v.technical.counts.RELAY_REQUEST,1);assert.equal(v.technical.counts.RELAY_RESPONSE,1);assert.equal(v.media,"UNKNOWN");});
test("duplicate heartbeat reads do not fabricate callback",()=>{const f=fixture();f.b.onTechnicalState(tech());const a=f.b.snapshot(),b=f.b.snapshot();assert.equal(b.sequence,a.sequence+1);assert.equal(b.technical.counts.ACTIVE,1)});
test("no raw transcript, audio, ID or unknown error leaks",()=>{const f=fixture();f.b.onTechnicalState({...tech("RELAY_FAILED","PRIVATE_SECRET"),audio:[1],text:"PRIVATE_SECRET",callId:"PRIVATE_SECRET"});f.b.onHealth(health("ACTIVE_NO_TEXT",{rows:["PRIVATE_SECRET"]}));const v=projectOwnerSignals(f.b.snapshot());assert.equal(v.technical.latest.reasonCode,"UNKNOWN");assert.ok(!JSON.stringify(v).includes("PRIVATE_SECRET"));assert.equal(v.view.stage,"ACTIVE_NO_TEXT")});
test("unknown stage counted as invalid, not made active",()=>{const f=fixture();assert.equal(f.b.onTechnicalState(tech("PRIVATE_SECRET")),false);assert.equal(f.b.snapshot().technical.invalidCount,1);assert.equal(f.b.snapshot().technical.latest,null)});
test("live getHealth distinct from last callback",()=>{const f=fixture();f.b.onHealth(health("STARTING"));f.setTime(1300);let a=f.b.snapshot(),b=f.b.snapshot({readHealth:()=>health("ACTIVE")});assert.equal(a.view.source,"LAST_CALLBACK_NOT_CURRENT");assert.equal(a.view.ageMs,300);assert.equal(b.view.source,"OWNER_CACHED_READ");assert.equal(b.view.stage,"ACTIVE")});
test("old owner closures invalid after binding change",()=>{const f=fixture();const b=f.a.bind();assert.equal(f.b.onTechnicalState(tech()),false);assert.equal(f.b.snapshot().status,"UNAVAILABLE");assert.equal(b.onTechnicalState(tech()),true)});
test("new document epoch invalidates prior owner",()=>{const f=fixture();f.c.epoch={};assert.equal(f.b.onTechnicalState(tech()),false);assert.equal(f.a.bind().snapshot().technical.latest,null)});
test("authority revoked then restored does not revive old owner",()=>{const f=fixture();f.c.authorized=false;assert.equal(f.b.snapshot().status,"UNAVAILABLE");f.c.authorized=true;assert.equal(f.b.onHealth(health()),false)});
test("clock rollback drops coverage",()=>{const f=fixture();f.setTime(900);assert.equal(f.b.snapshot().status,"UNAVAILABLE")});
test("explicit detach revokes callback",()=>{const f=fixture();f.b.revoke();assert.equal(f.b.onTechnicalState(tech()),false)});
test("getter failure remains partial not complete",()=>{const f=fixture();const x=f.b.snapshot({readHealth:()=>{throw Error()},readGeometry:()=>{throw Error()}});assert.equal(x.status,"PARTIAL");assert.equal(x.geometry,null);assert.equal(x.view,null)});
test("revocation during cached read invalidates entire snapshot",()=>{const f=fixture();const x=f.b.snapshot({readHealth:()=>{f.c.authorized=false;return health()}});assert.equal(x.status,"UNAVAILABLE")});
test("placement count is not paint count, overlap unknown",()=>{const f=fixture();const x=f.b.snapshot({readGeometry:()=>({id:"TRANSCRIPT_OVERLAY",mode:"EMBEDDED",visible:true,rect:{x:12,y:12,w:360,h:200},reason:"PLACED",renderCount:5,renderCostMs:0.8})});assert.equal(x.geometry.placementChangeCount,5);assert.equal(x.geometry.scope,"CACHED_OWNER_PLACEMENT_NOT_PAINT");assert.equal(x.geometry.overlap,null);assert.equal(x.geometry.controlCoverage,"UNKNOWN")});
test("inconsistent visible geometry rejected",()=>{const f=fixture();assert.equal(f.b.snapshot({readGeometry:()=>({id:"TRANSCRIPT_OVERLAY",mode:"EMBEDDED",visible:true,rect:null})}).geometry,null)});
test("relay rejects unknown scope and sequence",()=>{assert.equal(projectOwnerSignals({schema:CONTRACT.schema,status:"PARTIAL",scope:"foreign",sequence:1}).status,"UNAVAILABLE");assert.equal(projectOwnerSignals({schema:CONTRACT.schema,status:"PARTIAL",scope:"SAME_DOCUMENT_TECHNICAL_ONLY",sequence:-1}).status,"UNAVAILABLE")});
test("relay fixed keys strips spoofed media and unexpected fields",()=>{const f=fixture();f.b.onTechnicalState(tech());const v=f.b.snapshot();v.media="VERIFIED";v.componentCost="DIRECT";v.text="PRIVATE_SECRET";v.technical.counts.PRIVATE_SECRET=44;const out=projectOwnerSignals(v);assert.equal(out.media,"UNKNOWN");assert.equal(out.componentCost,"UNKNOWN");assert.ok(!JSON.stringify(out).includes("PRIVATE_SECRET"))});
test("exact TRA owner: unconfigured failure and no view/capture",async()=>{const f=fixture();let attempted=0;const own=createOpiViewOwner({startController:async()=>{attempted++;throw Object.assign(Error("fixture"),{code:"provider-unconfigured"})},authorizeStart:()=>true,authorizeView:()=>false,authorityCurrent:()=>false,onHealth:f.b.onHealth});
 const r=await own.start({context:{callId:"fixture"},proof:{isTrusted:true,explicitStart:true}});assert.equal(r.ok,false);assert.equal(attempted,1);const x=f.b.snapshot({readHealth:own.getHealth});assert.equal(x.view.stage,"PROVIDER_UNCONFIGURED");assert.equal(x.view.reasonCode,"provider-unconfigured");assert.equal(x.view.availability,"UNCONFIGURED");assert.equal(x.media,"UNKNOWN");});
test("exact TRA owner: missing grant is distinct",async()=>{const f=fixture();const own=createOpiViewOwner({startController:async()=>{throw Object.assign(Error(),{code:"grant-missing"})},authorizeStart:()=>true,authorizeView:()=>false,authorityCurrent:()=>false,onHealth:f.b.onHealth});await own.start({context:{callId:"fixture"},proof:{isTrusted:true,explicitStart:true}});assert.equal(f.b.snapshot({readHealth:own.getHealth}).view.stage,"GRANT_MISSING")});
test("exact TRA controller early availability path: no capture",async()=>{
 const f=fixture();let listener,postCount=0,captureCount=0;
 const port={onMessage:{addListener(fn){listener=fn}},onDisconnect:{addListener(){}},postMessage(m){postCount++;queueMicrotask(()=>listener({id:m.id,ok:true,configured:false,grantAvailable:false,active:false}))},disconnect(){}};
 // Exact source bytes verified above. Remove import/export declarations ONLY
 // to run the early branch in VM; all media helpers are fail-on-call sentinels.
 const script=ctl.replace(/^import .*;\r?$/gm,"").replace(/\bexport (?=(?:const|function|async function)\b)/g,"");
 const unavailable=()=>{captureCount++;throw Error("media forbidden in fixture")};
 const ctx={AbortController,Date,Error,Map,Set,Object,Array,Number,String,Promise,setTimeout,clearTimeout,setInterval,clearInterval,queueMicrotask,startOpiCapture:unavailable,validateWav:unavailable,startMetadata:unavailable,normalizeLease:unavailable,windowMetadata:unavailable};
 vm.createContext(ctx);vm.runInContext(script+"\nthis.run=startDocumentOpiSession;",ctx);
 await assert.rejects(()=>ctx.run({explicitStart:true,openPort:()=>port,resolveSources:unavailable,sourceStillCurrent:()=>false,subscribeState:()=>()=>{},workletUrl:"fixture",onTechnicalState:f.b.onTechnicalState,onStop:()=>{},onSnapshot:()=>{}}));
 const x=f.b.snapshot();assert.equal(captureCount,0);assert.equal(postCount,1);assert.equal(x.technical.counts.AVAILABILITY,1);assert.equal(x.technical.counts.STOPPED,1);assert.equal(x.technical.latest.reasonCode,"provider-unconfigured");assert.equal(x.technical.counts.CAPTURE_START,0);});
test("exact OVE C02 shell cached geometry consumed without another layout",async()=>{
 const p="C:/Users/fila4/Desktop/Ser y Mente/Language/frentes/signal-interpreter/frentes/overlays/tareas-externas/OVE-SI65-R04/C02-NO-INSTALAR/OVE-SI65-R04-C02-ACUMULATIVO.patch";
 const bytes=readFileSync(p);assert.equal(createHash("sha256").update(bytes).digest("hex"),"9adae90d4fab19dde7b22068a9f96581ef9e2c5fcd2f42b7f867f4faa234ac4f");
 const blocks=bytes.toString("utf8").split(/(?=^diff --git )/m),scratch=mkdtempSync(path.join(dir,"ove-exact-"));
 try{
  for(const name of ["geometry.mjs","coordinator.mjs","shell.mjs"]){
   const block=blocks.find(s=>s.startsWith("diff --git a/extension/ove-ui/"+name+" "));assert.ok(block);
   const expected=block.match(/^index 0000000\.\.([a-f0-9]+)/m)[1];
   const content=block.split(/\r?\n/).filter(l=>l.startsWith("+")&&!l.startsWith("+++ ")).map(l=>l.slice(1)).join("\n")+"\n";
   const b=Buffer.from(content);assert.ok(hash(b).startsWith(expected));writeFileSync(path.join(scratch,name),b);
  }
  // No import of full shell here: this test invokes only the exact record
  // function; full shell/MV3 integration belongs to the OVE test suite.
  // Exercise the exact owner record producer and its getObservation contract
  // via extracted record function, with its original source text unchanged.
  const sh=readFileSync(path.join(scratch,"shell.mjs"),"utf8");
  const a=sh.indexOf(" function record(r,c,reason,start){"),b=sh.indexOf(" function placeNow()",a);
  assert.ok(a>=0&&b>a);
  const ctx={win:{performance:{now:()=>10}},active:true,disposed:false,obsRow:null,renderCount:0};vm.createContext(ctx);
  vm.runInContext(sh.slice(a,b)+"\nthis.recordFn=record",ctx);
  const r={x:50,y:80,w:360,h:200},c={viewport:{x:10,y:20,w:900,h:600}};
  ctx.recordFn(r,c,"PLACED",9);ctx.recordFn(r,c,"PLACED",9);
  const f=fixture(),v=f.b.snapshot({readGeometry:()=>ctx.obsRow});
  assert.equal(v.geometry.rect.x,40);assert.equal(v.geometry.rect.y,60);assert.equal(v.geometry.placementChangeCount,1);assert.equal(v.geometry.lastPlacementCostMs,1);assert.equal(v.geometry.overlap,null);
 }finally{rmSync(scratch,{recursive:true,force:true})}
});
