import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {createMenuBroker,createMenuSource,createMenuDashboard,waitForPlacement,MENU_SOURCE_PORT,MENU_DASHBOARD_PORT} from "./extension/ove-ui/menu-channel.mjs";
import {projectMenu,encodeMenuWire,decodeMenuWire} from "./extension/ove-ui/presentation-status.mjs";
import {createSourceBridge} from "./extension/ove-ui/source-view-bridge.mjs";
const out=[],root=path.dirname(fileURLToPath(import.meta.url)),delay=n=>new Promise(r=>setTimeout(r,n));
async function test(id,f){try{await f();out.push({id,pass:true})}catch(e){out.push({id,pass:false,error:String(e.stack||e)})}}
async function until(f){for(let i=0;i<60;i++){if(f())return;await delay(5)}throw Error("wait-timeout")}
class FakeEvent{constructor(t=true){this.isTrusted=t}}
globalThis.Event=FakeEvent;const event=new FakeEvent(),untrusted=new FakeEvent(false);
const ev=()=>{const l=new Set();return {addListener:f=>l.add(f),removeListener:f=>l.delete(f),emit:(...p)=>{for(const f of [...l])f(...p)}}};
const url="https://app.cloudinterpreter.com/call/test-call",dash="chrome-extension://fixture/extension/ui/popup.html";
const binding={callId:"test-call",tabId:1,documentId:"source-doc",sessionId:"synthetic-session",callStartedAt:"2026-12-10T00:00:00Z",generation:1};
const health=(view="CERRADO",stage="ACTIVE")=>({schema:"si-tra-health/v1",stage,view,reasonCode:null,availability:"AVAILABLE"});
const clear={stage:"VIEW_ERASURE_CLEAR",pending:0};
const bstate=(view)=>({registered:true,busy:false,local:view==="EMBEBIDO",remote:view==="PESTANA",remoteCommitted:view==="PESTANA",cleanupWatch:false});
const project=(view="CERRADO")=>projectMenu({authorized:true,featureEnabled:true,current:true,health:health(view),bridge:bstate(view),cleanup:clear});
function rig({authorize=true,prepare=()=>true,timeout=160}={}){
 const incoming=ev(),updated=ev(),removed=ev(),calls=[],messages=[],ports=[],tabMap=new Map([[1,{id:1,windowId:7,url,active:false}],[2,{id:2,windowId:7,url:dash,active:true}],[3,{id:3,windowId:8,url:dash,active:true}]]);
 const tabs={onUpdated:updated,onRemoved:removed,async get(id){const t=tabMap.get(id);if(!t)throw Error("No tab");return {...t}},async update(id,q){calls.push({id,q});if(q.active){for(const t of tabMap.values())if(t.windowId===tabMap.get(id).windowId)t.active=t.id===id}return tabs.get(id)}};
 const runtime={id:"fixture",getURL:p=>"chrome-extension://fixture/"+p,onConnect:incoming};
 let scope={authorized:true,activeCall:true,epoch:{}},current={...binding},view="CERRADO",contextStart=binding.callStartedAt,clock=1000,applied=0,invalidated=0,authCount=0,source=null,proofSeen=null,accept=authorize;
 const broker=createMenuBroker({runtime,tabs,authorizeSource:async sender=>{authCount++;return accept?{ok:true,tabId:sender.tab.id,documentId:sender.documentId,callId:"test-call",callStartedAt:contextStart}:{ok:false}},timeoutMs:timeout,clock:()=>clock});
 function connect(name,tabId,extra={}){
  const t=tabMap.get(tabId),client={name,onMessage:ev(),onDisconnect:ev()},server={name,sender:{id:"fixture",url:t.url,frameId:0,documentId:tabId===1?"source-doc":"doc-"+tabId,documentLifecycle:"active",tab:{...t},...extra},onMessage:ev(),onDisconnect:ev()};
  let dead=false;function close(){if(dead)return;dead=true;queueMicrotask(()=>{client.onDisconnect.emit();server.onDisconnect.emit()})}
  client.disconnect=server.disconnect=close;
  client.postMessage=m=>{if(dead)throw Error("dead");messages.push({from:"client",name,msg:structuredClone(m)});queueMicrotask(()=>{if(!dead)server.onMessage.emit(structuredClone(m))})};
  server.postMessage=m=>{if(dead)throw Error("dead");messages.push({from:"server",name,msg:structuredClone(m)});queueMicrotask(()=>{if(!dead)client.onMessage.emit(structuredClone(m))})};
  ports.push({client,server,dead:()=>dead});incoming.emit(server);return client
 }
 function runtimeFor(id,extra={}){return {connect:({name})=>connect(name,id,extra)}}
 const dashboard=createMenuDashboard({runtime:runtimeFor(2),onInvalidate:()=>invalidated++,timeoutMs:timeout+80});
 source=createMenuSource({runtime:runtimeFor(1),readScope:()=>scope,getBinding:()=>current,readMenu:()=>scope.authorized&&scope.activeCall?project(view):projectMenu({}),clock:()=>clock,prepareRestore:prepare,apply(op,proof){proofSeen=proof;if(!source.authorizeMenuCommand({op,binding:current,proof}))return false;applied++;view=op==="RESTORE"?"EMBEBIDO":"CERRADO";return true}});
 const start=async()=>{assert(source.connect());await until(()=>source.state().ready)};
 const menuActive=()=>{for(const t of tabMap.values())if(t.windowId===7)t.active=t.id===2};
 return {broker,source,dashboard,start,connect,runtimeFor,tabs,tabMap,updated,removed,calls,messages,ports,menuActive,view:()=>view,applied:()=>applied,invalidated:()=>invalidated,authCount:()=>authCount,proof:()=>proofSeen,setView:v=>view=v,setBinding:b=>current=b,setScope:s=>scope=s,newEpoch:()=>scope={...scope,epoch:{}},setContextStart:x=>contextStart=x,setAuthorized:x=>accept=x,advance:n=>clock+=n,dispose(){dashboard.dispose();source.dispose();broker.dispose()}}
}
const scenario=async f=>{const r=rig();try{await r.start();await f(r)}finally{r.dispose()}};
await test("wire-roundtrip-branded-local-projection",()=>{for(const v of ["CERRADO","EMBEBIDO","PESTANA"]){const m=project(v),w=encodeMenuWire(m),q=decodeMenuWire(structuredClone(w));assert.deepEqual(q,m);assert(!JSON.stringify(w).includes("Transcripcion"))}});
await test("wire-rejects-extra-text-or-id",()=>{const w=encodeMenuWire(project());assert.equal(decodeMenuWire({...w,raw:"private"}),null);assert.equal(decodeMenuWire({...w,d:999}),null);assert.equal(decodeMenuWire({...w,view:2}),null)});
await test("wire-no-false-action",()=>{const w=encodeMenuWire(project("PESTANA"));assert.equal(decodeMenuWire({...w,close:true}),null);assert.equal(encodeMenuWire({...project()}),null)});
await test("wire-all-diagnostic-reasons",()=>{for(const reasonCode of ["provider-unconfigured","grant-missing","provider-unavailable","source-route","call-not-attested","view-unavailable","identity-lost","lab-active","timeout"]){const m=projectMenu({authorized:true,featureEnabled:true,availability:{state:"UNAVAILABLE",reasonCode,captureVerified:false,providerVerified:false}});assert.deepEqual(decodeMenuWire(encodeMenuWire(m)),m)}});
await test("authenticated-read-close-restore",()=>scenario(async r=>{let m=await r.dashboard.read();assert(m.restore&&!m.close);assert(await r.dashboard.command("RESTORE",event));assert.equal(r.view(),"EMBEBIDO");assert.equal(r.applied(),1);assert.deepEqual(r.calls,[{id:1,q:{active:true}}]);r.menuActive();m=await r.dashboard.read();assert(m.close);assert(await r.dashboard.command("CLOSE",event));assert.equal(r.view(),"CERRADO");assert.equal(r.calls.length,1);assert.equal(r.applied(),2)}));
await test("dashboard-read-has-no-private-identifiers",()=>scenario(async r=>{await r.dashboard.read();const m=r.messages.filter(x=>x.name===MENU_DASHBOARD_PORT);assert(!/synthetic-session|source-doc|test-call|ticket|binding/.test(JSON.stringify(m)))}));
await test("untrusted-click-denied-before-message",()=>scenario(async r=>{await r.dashboard.read();const n=r.messages.length;assert(!await r.dashboard.command("RESTORE",untrusted));assert.equal(r.messages.length,n);assert.equal(r.applied(),0)}));
await test("one-shot-consumption-replay-denied",()=>scenario(async r=>{await r.dashboard.read();assert(await r.dashboard.command("RESTORE",event));assert(!await r.dashboard.command("RESTORE",event));assert(!r.source.authorizeMenuCommand({op:"RESTORE",binding,proof:r.proof()}));assert.equal(r.applied(),1)}));
await test("wrong-op-denied",()=>scenario(async r=>{await r.dashboard.read();assert(!await r.dashboard.command("CLOSE",event));assert.equal(r.applied(),0)}));
await test("wrong-window-denied",()=>scenario(async r=>{const d=createMenuDashboard({runtime:r.runtimeFor(3),timeoutMs:220});try{assert.equal((await d.read()).state,"UNKNOWN")}finally{d.dispose()}}));
await test("wrong-dashboard-sender-denied",()=>scenario(async r=>{const d=createMenuDashboard({runtime:r.runtimeFor(2,{url:"https://example.invalid"}),timeoutMs:220});try{assert.equal((await d.read()).state,"UNKNOWN");assert.equal(r.applied(),0)}finally{d.dispose()}}));
await test("subframe-rejected",()=>scenario(async r=>{const d=createMenuDashboard({runtime:r.runtimeFor(2,{frameId:1}),timeoutMs:220});try{assert.equal((await d.read()).state,"UNKNOWN")}finally{d.dispose()}}));
await test("worker-source-context-reauth",()=>scenario(async r=>{await r.dashboard.read();r.setAuthorized(false);assert(!await r.dashboard.command("RESTORE",event));assert.equal(r.applied(),0);assert.equal(r.calls.length,0)}));
await test("same-route-new-call-start-denied",()=>scenario(async r=>{await r.dashboard.read();r.setContextStart("2026-12-10T00:05:00Z");assert(!await r.dashboard.command("RESTORE",event));assert.equal(r.calls.length,0)}));
await test("binding-generation-stale-denied",()=>scenario(async r=>{await r.dashboard.read();r.setBinding({...binding,generation:2});assert(!await r.dashboard.command("RESTORE",event));assert.equal(r.applied(),0);assert.equal(r.calls.length,0)}));
await test("scope-epoch-changed-denied",()=>scenario(async r=>{await r.dashboard.read();r.newEpoch();assert(!await r.dashboard.command("RESTORE",event));assert.equal(r.applied(),0);assert.equal(r.calls.length,0)}));
await test("expired-read-ticket-no-focus",()=>scenario(async r=>{await r.dashboard.read();r.advance(15001);assert(!await r.dashboard.command("RESTORE",event));assert.equal(r.calls.length,0)}));
await test("inactive-dashboard-cannot-focus-call",()=>scenario(async r=>{await r.dashboard.read();r.tabMap.get(2).active=false;assert(!await r.dashboard.command("RESTORE",event));assert.equal(r.calls.length,0)}));
await test("source-navigation-invalidates-ticket",()=>scenario(async r=>{await r.dashboard.read();r.updated.emit(1,{status:"loading"});await delay(10);assert(r.invalidated()>0);assert(!await r.dashboard.command("RESTORE",event));assert.equal(r.applied(),0)}));
await test("source-removed-no-action",()=>scenario(async r=>{await r.dashboard.read();r.removed.emit(1);await delay(10);assert(!await r.dashboard.command("RESTORE",event));assert.equal(r.applied(),0)}));
await test("worker-dispose-clears-pending-and-no-auto-replay",()=>scenario(async r=>{await r.dashboard.read();r.broker.dispose();await delay(10);assert(!await r.dashboard.command("RESTORE",event));assert.equal(r.applied(),0)}));
await test("source-no-safe-geometry-denies-restore",async()=>{const r=rig({prepare:()=>false});try{await r.start();await r.dashboard.read();assert(!await r.dashboard.command("RESTORE",event));assert.equal(r.applied(),0)}finally{r.dispose()}});
await test("async-cancel-no-late-restore",async()=>{let resume;const r=rig({prepare:()=>new Promise(q=>resume=q),timeout:80});try{await r.start();await r.dashboard.read();const pending=r.dashboard.command("RESTORE",event);await until(()=>!!resume);await delay(100);resume(true);assert(!await pending);await delay(10);assert.equal(r.applied(),0)}finally{r.dispose()}});
await test("epoch-change-during-geometry-await",async()=>{let resume;const r=rig({prepare:()=>new Promise(q=>resume=q)});try{await r.start();await r.dashboard.read();const p=r.dashboard.command("RESTORE",event);await until(()=>!!resume);r.newEpoch();resume(true);assert(!await p);assert.equal(r.applied(),0)}finally{r.dispose()}});
await test("dashboard-disconnect-cancels-late-restore",async()=>{let resume;const r=rig({prepare:()=>new Promise(q=>resume=q)});try{await r.start();await r.dashboard.read();const p=r.dashboard.command("RESTORE",event);await until(()=>!!resume);r.dashboard.dispose();await delay(10);resume(true);assert(!await p);await delay(10);assert.equal(r.applied(),0)}finally{r.dispose()}});
await test("placement-event-not-poll",async()=>{const e=ev();let ready=false,reads=0;const p=waitForPlacement({placement:{subscribe:f=>{e.addListener(f);return()=>e.removeListener(f)},snapshot:()=>{reads++;return{verified:ready}}},isVisible:()=>true,timeoutMs:100});await delay(20);assert.equal(reads,1);ready=true;e.emit();assert(await p);assert.equal(reads,2)});
await test("placement-hidden-not-ready",async()=>{const p=waitForPlacement({placement:{subscribe:()=>()=>{},snapshot:()=>({verified:true})},isVisible:()=>false,timeoutMs:20});assert(!await p)});
await test("ambiguous-source-same-window-denied",()=>scenario(async r=>{r.tabMap.set(4,{id:4,windowId:7,url,active:false});const p=r.connect(MENU_SOURCE_PORT,4,{documentId:"source-doc-2"});p.postMessage({type:"register"});await until(()=>r.broker.state().sources===2);await delay(20);assert.equal((await r.dashboard.read()).state,"UNKNOWN");assert.equal(r.applied(),0);p.disconnect()}));
await test("source-registration-denied-by-authority",async()=>{const r=rig({authorize:false});try{assert(r.source.connect());await delay(30);assert(!r.source.state().ready);assert.equal((await r.dashboard.read()).state,"UNKNOWN")}finally{r.dispose()}});
await test("source-ticket-replaced-denies-focus",()=>scenario(async r=>{await r.dashboard.read();r.setView("EMBEBIDO");assert(!await r.dashboard.command("RESTORE",event));assert.equal(r.calls.length,0)}));
await test("focus-ready-precedes-tab-update",()=>scenario(async r=>{await r.dashboard.read();assert(await r.dashboard.command("RESTORE",event));const a=r.messages.findIndex(x=>x.msg.type==="focus-ready"),b=r.messages.findIndex(x=>x.msg.type==="continue");assert(a>=0&&b>a&&r.calls.length===1)}));
const report={status:out.every(x=>x.pass)?"PASS":"FAIL",tests:out.length,passed:out.filter(x=>x.pass).length,results:out,qualification:"Node exact OVE modules. Simulated async Chrome ports/tabs/sender/authority, trusted Event synthetic boundary. No live browser, provider, calls, capture, MIC, network or installation."};
fs.writeFileSync(process.argv[2],JSON.stringify(report,null,2)+"\n");console.log(JSON.stringify({status:report.status,tests:report.tests,passed:report.passed,failures:out.filter(x=>!x.pass)}));if(report.status!=="PASS")process.exitCode=1;
