import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {createOwnerSignals,projectOwnerSignals} from "./FIXTURE/owner-signals.mjs";
import * as mock from "./FIXTURE/mock-controller.mjs";
const root=new URL("./FIXTURE/",import.meta.url),hostFile=new URL("./DELTA/extension/tra-opi/call-document.js",import.meta.url);
const ctx={ok:true,callId:"synthetic-call",documentId:"synthetic-doc",tabId:4,callStartedAt:"2026-12-09T00:00:00Z"};
function ev(){const set=new Set();return {addListener:f=>set.add(f),removeListener:f=>set.delete(f),fire:(...x)=>{for(const f of [...set])f(...x)}}}
async function setup({synthetic=false,contextGate,availabilityGate,bindFault=false,noBind=false}={}){
 if(synthetic)mock.reset();
 let opens=0,reads=0,probes=0,clock=100,authorized=true,epoch=null,legacyCalls=0,binds=0;
 const scopes=[],events=new Map(),obs=createOwnerSignals({readContext:()=>({authorized,epoch}),clock:()=>++clock});
 function bindObservation(){
   binds++;if(bindFault)throw Error("fixture OBS failure");
   epoch={};const sink=obs.bind();assert.ok(sink);
   const s={sink,technical:[],health:[],revokes:0};scopes.push(s);
   return {onTechnicalState:x=>{s.technical.push(x);return sink.onTechnicalState(x)},onHealth:x=>{s.health.push(x);return sink.onHealth(x)},revoke:()=>{s.revokes++;sink.revoke()}};
 }
 const chrome={runtime:{id:"fixture",getURL:p=>new URL(synthetic&&p.endsWith("/live-controller.mjs")?"mock-controller.mjs":p.replace("extension/tra-opi/",""),root).href,
   sendMessage:async m=>{if(m.type==="SIGNAL_OPI_SOURCE_PROBE"){probes++;return {ok:false,reasonCode:"source-unavailable"}}reads++;if(contextGate)await contextGate;return {...ctx}},
   onMessage:ev(),onConnect:ev(),connect:()=>{opens++;const onMessage=ev(),onDisconnect=ev();
     return {onMessage,onDisconnect,disconnect:()=>onDisconnect.fire(),postMessage:m=>{if(m.op==="availability")void (async()=>{if(availabilityGate)await availabilityGate;onMessage.fire({id:m.id,ok:true,configured:false,grantAvailable:false,active:false})})()}};
   }},storage:{onChanged:ev()}};
 const sandbox={chrome,location:{origin:"https://app.cloudinterpreter.com",pathname:"/call/synthetic-call"},document:{},Event:class {constructor(trusted){this.isTrusted=trusted}},addEventListener:(n,fn)=>{if(!events.has(n))events.set(n,ev());events.get(n).addListener(fn)},removeEventListener:(n,fn)=>events.get(n)?.removeListener(fn),console};
 const realm=vm.createContext(sandbox);vm.runInContext("window=globalThis;window.top=window;",realm);
 vm.runInContext(fs.readFileSync(new URL("source-context.js",root),"utf8"),realm);
 const script=new vm.Script(fs.readFileSync(hostFile,"utf8"),{filename:hostFile.pathname,importModuleDynamically:vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER});
 script.runInContext(realm);
 const api=realm.SignalOpiCallDocument;
 const integration={authorizeClaim:()=>false,authorizeAction:()=>false,onHealth:()=>legacyCalls++,onTechnicalState:()=>legacyCalls++,...(!noBind&&{bindObservation})};
 const host=await api.getR04Host(integration);
 return {host,api,integration,scopes,click:()=>new realm.Event(true),fake:()=>new realm.Event(false),pagehide:()=>{authorized=false;events.get("pagehide")?.fire()},counts:()=>({opens,reads,probes,legacyCalls,binds})};
}
test("actual host/controller and OBS C04: two failed authorized attempts use new closures; no capture/probes",async()=>{
 const f=await setup();assert.equal((await f.host.start(f.fake())).ok,false);assert.equal(f.counts().binds,0);
 for(let i=0;i<2;i++){const r=await f.host.start(f.click());assert.equal(r.reasonCode,"provider-unconfigured");assert.equal(f.host.getBinding(),null);const s=f.scopes[i];assert.deepEqual(s.technical.map(x=>x.stage),["AVAILABILITY","STOPPED"]);assert.deepEqual(s.health.map(x=>x.stage),["STARTING","PROVIDER_UNCONFIGURED"]);assert.equal(s.revokes,1);assert.equal(s.sink.snapshot().status,"UNAVAILABLE")}
 assert.equal(f.counts().opens,2);assert.equal(f.counts().probes,0);assert.equal(f.counts().legacyCalls,0);assert.notEqual(f.scopes[0].sink,f.scopes[1].sink)
});
test("cached host doesn't forward unscoped legacy callbacks or create a capture on OBS failure",async()=>{
 for(const mode of [{bindFault:true},{noBind:true}]){const f=await setup(mode);const r=await f.host.start(f.click());assert.equal(r.reasonCode,"provider-unconfigured");assert.equal(f.counts().legacyCalls,0);assert.equal(f.counts().probes,0);assert.equal(f.counts().opens,1)}
});
test("same document new authorized session, retired controller late callbacks cannot change live binding or OBS",async()=>{
 const f=await setup({synthetic:true});const a=await f.host.start(f.click());assert.equal(a.ok,true);const old=mock.getRecords()[0];assert.equal(f.host.stop(f.click()),true);assert.equal(f.scopes[0].revokes,1);
 const b=await f.host.start(f.click());assert.equal(b.ok,true);const current=f.scopes[1];const count=current.technical.length;
 old.opts.onTechnicalState({stage:"RELAY_RESPONSE",reasonCode:null});old.opts.onSnapshot({state:"active",rows:[{id:"fake",text:"late"}],gaps:[]});old.opts.onStop("identity-lost");
 assert.equal(current.technical.length,count);assert.equal(f.host.getBinding().sessionId,b.binding.sessionId);assert.equal(f.host.getBinding().generation,b.binding.generation);
 const snapshot=projectOwnerSignals(current.sink.snapshot({readHealth:f.host.getHealth}));assert.equal(snapshot.status,"PARTIAL");assert.equal(snapshot.technical.counts.RELAY_RESPONSE,0);assert.equal(snapshot.media,"UNKNOWN");assert.doesNotMatch(JSON.stringify(snapshot),/synthetic-call|fixture-session|"late"/);assert.equal(f.host.stop(f.click()),true);assert.equal(current.revokes,1)
});
test("pagehide during source context read permanently retires host before provider port",async()=>{
 let release;const gate=new Promise(r=>release=r);const f=await setup({contextGate:gate});const pending=f.host.start(f.click());assert.equal(f.counts().reads,1);f.pagehide();release();const r=await pending;assert.equal(r.reasonCode,"identity-lost");assert.equal(f.counts().opens,0);assert.equal(f.counts().binds,0);assert.equal((await f.host.start(f.click())).reasonCode,"identity-lost");await assert.rejects(()=>f.api.getR04Host(f.integration),/identity-lost/)
});
test("pagehide during actual broker availability cancels request; late reply cannot start source or rebind",async()=>{
 let release;const gate=new Promise(r=>release=r);const f=await setup({availabilityGate:gate});const pending=f.host.start(f.click());for(let i=0;i<20&&!f.counts().opens;i++)await Promise.resolve();assert.equal(f.counts().opens,1);f.pagehide();release();const r=await pending;assert.equal(r.ok,false);assert.equal(f.counts().probes,0);assert.equal(f.scopes[0].revokes,1);assert.equal(f.host.getBinding(),null);assert.equal((await f.host.start(f.click())).reasonCode,"identity-lost")
});
test("pagehide while synthetic controller startup is suspended stops late controller exactly once",async()=>{
 const f=await setup({synthetic:true});const release=mock.holdNext();const pending=f.host.start(f.click());for(let i=0;i<20&&!mock.getRecords().length;i++)await Promise.resolve();const r=mock.getRecords()[0];assert.ok(r);f.pagehide();release();assert.equal((await pending).ok,false);assert.equal(r.stops,1);assert.equal(f.host.getBinding(),null);assert.equal(f.scopes[0].revokes,1);assert.equal((await f.host.start(f.click())).reasonCode,"identity-lost")
});
test("active session pagehide retires OBS and stale host actions without reinviving capture",async()=>{
 const f=await setup({synthetic:true});const a=await f.host.start(f.click());assert.equal(a.ok,true);f.pagehide();assert.equal(mock.getRecords()[0].stops,1);assert.equal(f.scopes[0].revokes,1);assert.equal(f.host.getBinding(),null);assert.equal(f.host.stop(f.click()),false);assert.equal(f.host.connectView({binding:a.binding}),null);assert.equal(f.scopes[0].sink.snapshot().status,"UNAVAILABLE")
});
