import test from "node:test";
import assert from "node:assert/strict";
import {createOpiViewOwner} from "./DELTA/extension/tra-opi/session-view-owner.mjs";
import {createOpiWireProducer,createErasureAwareTransport} from "./DELTA/extension/tra-opi/view-wire.mjs";
import {createViewClient} from "./FIXTURE/view-client.mjs";
const ctx={callId:"synthetic-call",documentId:"synthetic-doc",tabId:4,callStartedAt:"2026-12-09T00:00:00Z"};
const raw={...ctx,sessionId:"synthetic-session"};
const p={isTrusted:true,explicitStart:true,explicitStop:true};
const rows=[{id:"r1",role:"POR IDENTIFICAR",text:"synthetic only"}];
const snap={state:"active",rows,gaps:[],microphonePaused:false};
async function setup(){
 let starts=0,stops=0,assigns=0,opts,serial=0,nonce=0;
 const cleanup=[],timers=new Map();let timerSerial=0;
 const owner=createOpiViewOwner({startController:async x=>{opts=x;starts++;return {binding:raw,snapshot:()=>snap,assignRole:(id,role)=>{if(id!=="r1"||role!=="LEP")return false;assigns++;return true},stop:()=>stops++}},authorizeStart:(_b,proof)=>proof===p,authorizeView:(_b,_op,proof)=>proof===p,authorityCurrent:()=>true});
 const started=await owner.start({context:ctx,proof:p});assert.equal(started.ok,true);
 const binding=started.binding;
 const producer=createOpiWireProducer({owner,authorizeClaim:x=>x.identity==="attested"&&x.proof===p,nonceFactory:()=>"synthetic_nonce_"+String(++nonce).padStart(4,"0"),onCleanup:x=>cleanup.push(x),setTimer:fn=>{timers.set(++timerSerial,fn);return timerSerial},clearTimer:id=>timers.delete(id)});
 function attach(kind,{asyncErase=false,acceptErase=true,localClear=false,hold=false,holdDetached=false}={}){
   const token="synthetic_token_"+String(++serial).padStart(4,"0");
   let listener,disc,visible=[],removal=false,verified=acceptErase,clearWorks=true,wire=[],held=[],disconnected=false;
   let view;
   const renderer={render(s){visible=structuredClone(s.rows);return true},clear(){if(!clearWorks)return false;visible=[];return true}};
   const sendToClient=m=>{wire.push(m.type);if(hold&&m.type==="purge"||holdDetached&&m.type==="detached"){held.push(m);return true}listener?.(m);return true};
   const transport={send:m=>view.receive(m),subscribe:fn=>{listener=fn;return()=>listener=null},onDisconnect:fn=>{disc=fn;return()=>disc=null},close:()=>{disconnected=true;view.disconnect()}};
   view=producer.connect({binding,viewToken:token,kind,identity:"attested",proof:p,send:sendToClient,purge:()=>removal||(localClear&&renderer.clear()),verifyErasure:asyncErase?(_r,i)=>verified&&i.identity==="attested"&&i.viewToken===token:undefined});
   if(!view)return null;
   const wrapped=asyncErase?createErasureAwareTransport({binding,viewToken:token,transport,renderer}):transport;
   const c=createViewClient({binding,viewToken:token,kind,transport:wrapped,renderer,isPresented:()=>visible.length>0});
   assert.equal(c.attach(),true);assert.equal(c.state().ready,true);assert.equal(view.ready(),true);
   const envelope=(op,more={})=>({op,binding,viewToken:token,generation:binding.generation,...more});
   return {view,c,wrapped,token,envelope,visible:()=>visible,wire:()=>wire,allowErase:()=>verified=true,failClear:()=>clearWorks=false,allowClear:()=>clearWorks=true,deliverPurge:()=>{const m=held.shift();listener?.(m);return m},held:()=>held.slice(),confirmRemoval:()=>removal=true,disconnect:()=>{disc?.();view.disconnect()},disconnected:()=>disconnected};
 }
 return {owner,producer,binding,attach,cleanup,expireErasure:()=>{for(const [id,fn] of [...timers]){timers.delete(id);fn()}},counts:()=>({starts,stops,assigns}),publish:s=>opts.onSnapshot(s)};
}
test("C03 two-phase handoff erases old DOM before commit; physical tab remains, no engine restart",async()=>{
 const f=await setup();try{
 const t=f.attach("TAB",{asyncErase:true});assert.equal(t.view.commit(p),true);
 const next=f.attach("EMBEDDED",{localClear:true});assert.equal(next.view.commit(p),false);assert.equal(t.visible().length,1);
 assert.equal(t.view.requestErasure(p),true);assert.equal(t.visible().length,0);assert.equal(t.view.erasureVerified(),true);assert.equal(t.wrapped.isErased(),true);
 assert.equal(next.view.commit(p),true);assert.equal(next.visible().length,1);assert.equal(t.c.state().closed,true);assert.equal(f.producer.hasPendingErasure(),false);assert.deepEqual(f.counts(),{starts:1,stops:0,assigns:0});
 }finally{f.owner.revoke()}
});
test("C03 revocation stops capture without waiting AC or erasure; late authenticated ACK clears only cleanup",async()=>{
 const f=await setup();const t=f.attach("TAB",{asyncErase:true,hold:true});t.view.commit(p);
 f.owner.revoke();assert.equal(f.counts().stops,1);assert.equal(f.producer.hasPendingErasure(),true);assert.equal(f.owner.getHealth().stage,"VIEW_CLEANUP_UNVERIFIED");
 assert.equal(t.view.receive(t.envelope("attach",{kind:"TAB"})),false);assert.equal(t.view.assign("r1","LEP",p),false);
 const m=t.held()[0];assert.equal(t.view.receive(t.envelope("purged",{nonce:"wrong_nonce_1234567890"})),false);
 t.deliverPurge();assert.equal(t.visible().length,0);assert.equal(f.producer.hasPendingErasure(),false);assert.equal(f.producer.getCleanup().stage,"VIEW_ERASURE_CLEAR");assert.equal(t.view.receive(t.envelope("purged",{nonce:m.nonce})),false);
 assert.equal(f.counts().stops,1);assert.equal(f.owner.getHealth().stage,"VIEW_CLEANUP_UNVERIFIED"); // historical diagnosis, not a new active session
});
test("C03 erasure request suspends queued text and late ACK; no sent IPC is accepted as erasure",async()=>{
 const f=await setup();try{const t=f.attach("TAB",{asyncErase:true,hold:true});t.view.commit(p);const next=f.attach("EMBEDDED",{localClear:true});
 assert.equal(t.view.requestErasure(p),true);assert.equal(f.producer.hasPendingErasure(),true);assert.equal(t.view.erasureVerified(),false);
 const before=t.wire().length;f.publish({...snap,rows:[{id:"r2",role:"LEP",text:"new synthetic text"}]});assert.equal(t.wire().length,before);assert.equal(next.visible()[0].id,"r2");
 assert.equal(next.view.commit(p),false);assert.equal(t.view.assign("r1","LEP",p),false);
 t.deliverPurge();assert.equal(t.visible().length,0);assert.equal(next.view.commit(p),true);assert.equal(f.counts().stops,0)
 }finally{f.owner.revoke()}
});
test("C03 wrong document/generation or unverified renderer receipt cannot settle cleanup",async()=>{
 const f=await setup();const t=f.attach("TAB",{asyncErase:true,acceptErase:false,hold:true});t.view.commit(p);f.owner.revoke();
 const m=t.held()[0];assert.equal(t.view.receive({...t.envelope("purged",{nonce:m.nonce}),generation:99}),false);
 assert.equal(t.view.receive({...t.envelope("purged",{nonce:m.nonce}),binding:{...f.binding,documentId:"wrong"}}),false);
 t.deliverPurge();assert.equal(t.visible().length,0);assert.equal(f.producer.hasPendingErasure(),true);assert.equal(t.view.verifyRemoval(),false);
 t.confirmRemoval();assert.equal(t.view.verifyRemoval(),true);assert.equal(f.producer.hasPendingErasure(),false)
});
test("C03 failed renderer clear cannot generate ACK; exact physical removal may resolve",async()=>{
 const f=await setup();const t=f.attach("TAB",{asyncErase:true});t.view.commit(p);t.failClear();f.owner.revoke();
 assert.equal(t.visible().length,1);assert.equal(f.producer.hasPendingErasure(),true);assert.equal(t.view.erasureVerified(),false);assert.equal(t.view.confirmedClose(p),false);
 t.allowClear();t.confirmRemoval();assert.equal(t.view.verifyRemoval(),true);assert.equal(f.producer.hasPendingErasure(),false)
});
test("C03 no stale role assignment from staged, purged, wrong proof or unknown row",async()=>{
 const f=await setup();try{const t=f.attach("TAB",{asyncErase:true});
 assert.equal(t.view.assign("r1","LEP",p),false);t.view.commit(p);assert.equal(t.view.assign("r1","LEP",{}),false);assert.equal(t.view.assign("r2","LEP",p),false);assert.equal(t.view.assign("r1","INTÉRPRETE",p),false);assert.equal(t.view.assign("r1","LEP",p),true);assert.equal(f.counts().assigns,1);assert.equal(t.view.receive(t.envelope("assign",{id:"r1",role:"LEP"})),false);t.view.requestErasure(p);assert.equal(t.view.assign("r1","LEP",p),false)
 }finally{f.owner.revoke()}
});
test("C03 technical cleanup contains no identity, transcript or credential",async()=>{
 const f=await setup();const t=f.attach("TAB",{asyncErase:true,hold:true});t.view.commit(p);f.owner.revoke();t.deliverPurge();
 for(const e of f.cleanup){assert.deepEqual(Object.keys(e).sort(),["pending","stage"]);assert.doesNotMatch(JSON.stringify(e),/synthetic|token|secret|audio|text/i)}
});
test("C03 erasure-aware client denies fabricated ACK and late snapshots",async()=>{
 const f=await setup();try{const t=f.attach("TAB",{asyncErase:true});t.view.commit(p);
 assert.equal(t.wrapped.send(t.envelope("purged",{nonce:"synthetic_nonce_0001"})),false);
 t.view.requestErasure(p);assert.equal(t.wrapped.send(t.envelope("ack",{sequence:99})),false);assert.equal(t.visible().length,0)
 }finally{f.owner.revoke()}
});

test("C03 missing erase ACK stops only TRA after bounded timeout and leaves verifiable pending cleanup",async()=>{
 const f=await setup();const t=f.attach("TAB",{asyncErase:true,hold:true});t.view.commit(p);
 assert.equal(t.view.requestErasure(p),true);assert.equal(f.counts().stops,0);
 f.expireErasure();assert.equal(f.counts().stops,1);assert.equal(f.producer.hasPendingErasure(),true);
 assert.equal(t.view.confirmedClose(p),false);
 t.deliverPurge();assert.equal(t.c.state().closed,true);assert.equal(t.visible().length,0);assert.equal(f.producer.hasPendingErasure(),false);
 assert.equal(f.counts().stops,1)
});
test("C03 two outstanding views revoked: one confirmed erase cannot settle the other",async()=>{
 const f=await setup();const a=f.attach("TAB",{asyncErase:true,hold:true});a.view.commit(p);const b=f.attach("EMBEDDED",{asyncErase:true,hold:true});
 f.owner.revoke();assert.equal(f.producer.getCleanup().pending,2);assert.equal(f.counts().stops,1);
 a.deliverPurge();assert.equal(f.producer.getCleanup().pending,1);assert.equal(f.attach("TAB"),null);
 b.deliverPurge();assert.equal(f.producer.getCleanup().pending,0);assert.equal(f.counts().stops,1)
});

test("OVE exact C02 failure: a repeated clear cannot upgrade a negative physical erasure receipt",async()=>{
 const f=await setup();const old=f.attach("TAB",{holdDetached:true});assert.equal(old.view.commit(p),true);
 const next=f.attach("EMBEDDED",{localClear:true});assert.equal(next.view.ready(),true);
 assert.equal(next.view.commit(p),false);assert.equal(f.counts().stops,1);assert.equal(next.visible().length,0);
 assert.equal(old.visible().length,1);assert.equal(f.owner.getHealth().stage,"VIEW_CLEANUP_UNVERIFIED");assert.equal(f.producer.getCleanup().pending,1);
 assert.equal(old.view.confirmedClose(p),false);assert.equal(old.view.verifyRemoval(),false);assert.equal(f.producer.hasPendingErasure(),true);
 old.deliverPurge();assert.equal(old.visible().length,0);assert.equal(f.producer.hasPendingErasure(),true); // legacy IPC is not a verified receipt
 old.confirmRemoval();assert.equal(old.view.verifyRemoval(),true);assert.equal(f.producer.hasPendingErasure(),false);
 assert.equal(f.counts().stops,1);
});
