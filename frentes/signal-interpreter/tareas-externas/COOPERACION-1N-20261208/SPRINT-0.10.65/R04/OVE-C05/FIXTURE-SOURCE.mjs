import {createSourceBridge} from "./extension/ove-ui/source-view-bridge.mjs";
import {mountTraEmbedded} from "./extension/ove-ui/local-presentation.mjs";
import {createPresentationSignals} from "./extension/ove-ui/presentation-signals.mjs";
import {createOpiViewOwner} from "./extension/tra-opi/session-view-owner.mjs";
import {createOpiWireProducer} from "./extension/tra-opi/view-wire.mjs";
let starts=0,stops=0,lastStage="INIT",binding=null,owner=null,producer=null,bridge=null,authorizations=0;
const roots=new WeakMap(),as=Element.prototype.attachShadow;
Element.prototype.attachShadow=function(a){const r=as.call(this,a);roots.set(this,r);return r};
const rows=[{id:"a",role:"CLIENTE",language:"es",text:"FICTICIO_A",startMs:0,endMs:10},{id:"b",role:"LEP",language:"en",text:"FICTICIO_B",startMs:10,endMs:20},{id:"c",role:"INTÉRPRETE",language:"es",text:"FICTICIO_C",startMs:20,endMs:30}];
const snapshot=()=>({state:"active",rows,gaps:[],microphonePaused:false});
const ctx=await chrome.runtime.sendMessage({type:"fixture-context"});
const localProof={isTrusted:true,explicitStart:true,allowed:true};
let signalAuthorized=false,epoch=null,signalScope=null;const signals=createPresentationSignals({readContext:()=>({authorized:signalAuthorized,epoch}),clock:()=>performance.now()});
const bindObservation=()=>{signalAuthorized=true;epoch={};signalScope=signals.bind();return signalScope};
window.fixtureObservation=()=>signalScope?.snapshot(bridge)??null;
function state(){
 const h=document.getElementById("signal-interpreter-transcript-view"),s=bridge?.state();
 return {stage:lastStage,starts,stops,authorizations,bridge:s||null,cleanup:producer?.getCleanup(),health:owner?.getHealth()?.stage,embedded:!!h,rows:Array.from(roots.get(h)?.querySelectorAll(".text")||[]).map(x=>x.textContent)}
}
window.fixtureState=state;
window.workerState=()=>chrome.runtime.sendMessage({type:"fixture-state"});
const readContext=()=>({verified:true,viewport:{x:0,y:0,w:innerWidth,h:innerHeight},obstacles:[{x:0,y:0,w:innerWidth,h:55}]});
bridge=createSourceBridge({runtime:chrome.runtime,getHost:async integration=>{
  // Fixture controller is synthetic, never requests media or provider.
  const scope=integration.bindObservation?.();
  const ctl={binding:{...ctx,sessionId:"fixture-session"},snapshot,stop:()=>{stops++;binding=null},assignRole:()=>false};
  const proofs=new WeakSet();
  const issue=()=>{const p={isTrusted:true,allowed:true};proofs.add(p);return p};
  owner=createOpiViewOwner({startController:async()=>{starts++;return ctl},authorizeStart:(c,p)=>p===localProof&&c.callId===ctx.callId,authorizeView:(b,op,p)=>proofs.has(p),authorityCurrent:()=>!!binding||starts===1&&stops===0,onHealth:scope?.onHealth});
  producer=createOpiWireProducer({owner,authorizeClaim:x=>proofs.has(x.proof)});
  scope?.onTechnicalState?.({stage:"AVAILABILITY",reasonCode:null});const result=await owner.start({context:ctx,proof:localProof});if(!result.ok)throw Error(result.reasonCode);binding=result.binding;
  return {
   getBinding:()=>binding,getHealth:owner.getHealth,connectView:x=>{
    if(!integration.authorizeClaim(x))return null;authorizations++;
    const v=producer.connect({...x,proof:issue(),verifyErasure:(m,i)=>integration.verifyErasure(m,i)});
    return v&&Object.freeze({receive:v.receive,ready:v.ready,erasureVerified:v.erasureVerified,disconnect:v.disconnect})
   },
   action(b,t,op,p,details){
    if(!integration.authorizeAction(b,op,p,details))return false;
    const v=producer.get(t);if(!v)return false;const proof=issue();
    if(op==="commit")return v.commit(proof);if(op==="rollback")return v.rollback(proof);if(op==="confirmedClose")return v.confirmedClose(proof);if(op==="requestErasure")return v.requestErasure(proof);if(op==="verifyRemoval")return v.verifyRemoval();return false;
   }
  };
 },mountEmbedded:x=>mountTraEmbedded({...x,readContext,initial:x.initial??{x:40,y:100,w:420,h:280}}),bindObservation,onState:x=>{lastStage=x.stage;if(x.stage==="DISCONNECTED"){signalAuthorized=false;signalScope?.revoke()}}});
document.getElementById("bind").onclick=e=>void bridge.bindExisting(e);
document.getElementById("maximize").onclick=e=>void bridge.maximize(e);
document.getElementById("restore").onclick=e=>bridge.restoreEmbedded(e);
document.getElementById("closeview").onclick=e=>{window.closeDebug={trusted:e.isTrusted,before:state()};try{window.closeDebug.result=bridge.closeEmbedded(e)}catch(error){window.closeDebug.error=String(error.stack||error)}window.closeDebug.after=state()};
window.fixtureHeader=()=>{const h=document.getElementById("signal-interpreter-transcript-view"),r=roots.get(h).querySelector("header strong").getBoundingClientRect();return {x:r.x+20,y:r.y+r.height/2}};
window.untrusted=()=>document.getElementById("bind").dispatchEvent(new MouseEvent("click",{bubbles:true}));
window.fixtureReady=true;
