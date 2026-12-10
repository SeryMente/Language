import {createSourceBridge} from "./extension/ove-ui/source-view-bridge.mjs";
import {mountTraEmbedded} from "./extension/ove-ui/local-presentation.mjs";
import {createCallPresentation} from "./extension/ove-ui/call-presentation-entry.mjs";
import {createMenuSource,waitForPlacement} from "./extension/ove-ui/menu-channel.mjs";
import {createPlacementContext} from "./extension/ove-ui/placement-context.mjs";
import {createPresentationSignals} from "./extension/ove-ui/presentation-signals.mjs";
import {createOpiViewOwner} from "./extension/tra-opi/session-view-owner.mjs";
import {createOpiWireProducer} from "./extension/tra-opi/view-wire.mjs";
let starts=0,stops=0,stage="INIT",binding=null,owner=null,producer=null,bridge=null,entry=null,epoch={},authorized=true,placementDenied=false;
const roots=new WeakMap(),as=Element.prototype.attachShadow;
Element.prototype.attachShadow=function(a){const r=as.call(this,a);roots.set(this,r);return r};
const ctx=await chrome.runtime.sendMessage({type:"fixture-context"}),proof={fixture:true,isTrusted:true,explicitStart:true,allowed:true};
const readScope=()=>({authorized,activeCall:true,epoch,featureEnabled:true,fullscreen:false,hidden:document.visibilityState!=="visible",privacy:false});
const placement=createPlacementContext({readScope});
function publish(){if(placementDenied||document.visibilityState!=="visible"){placement.invalidate();return}placement.publish({epoch,viewport:{left:0,top:0,right:innerWidth,bottom:innerHeight},nativeRects:[{left:0,top:0,right:innerWidth,bottom:52}],coverage:"COMPLETE_OWNER_SELECTOR"})}
document.addEventListener("visibilitychange",publish);window.addEventListener("resize",publish);publish();
const obs=createPresentationSignals({readContext:()=>({authorized,epoch}),clock:()=>performance.now()});
const rows=[{id:"a",role:"CLIENTE",language:"es",text:"FICTICIO_A",startMs:0,endMs:10},{id:"b",role:"LEP",language:"en",text:"FICTICIO_B",startMs:10,endMs:20},{id:"c",role:"INTÉRPRETE",language:"es",text:"FICTICIO_C",startMs:20,endMs:30}];
const menu=createMenuSource({runtime:chrome.runtime,readScope,getBinding:()=>binding,readMenu:()=>entry.readMenu(),apply:(op,p)=>entry.menu(op,p),prepareRestore:()=>waitForPlacement({placement,isVisible:()=>document.visibilityState==="visible",timeoutMs:1200})});
bridge=createSourceBridge({runtime:chrome.runtime,authorizeMenuCommand:menu.authorizeMenuCommand,preparePlacement:()=>waitForPlacement({placement,isVisible:()=>document.visibilityState==="visible",timeoutMs:1200}),bindObservation:obs.bindObservation,onCleanup:obs.onCleanup,getHost:async integration=>{
 const sink=integration.bindObservation?.(),proofs=new WeakSet();
 const issue=()=>{const p={fixture:true};proofs.add(p);return p};
 const ctl={binding:{...ctx,sessionId:"fixture-session"},snapshot:()=>({state:"active",rows,gaps:[],microphonePaused:false}),stop(){stops++;binding=null},assignRole:()=>false};
 owner=createOpiViewOwner({startController:async()=>{starts++;return ctl},authorizeStart:(c,p)=>p===proof&&c.callId===ctx.callId,authorizeView:(b,op,p)=>proofs.has(p),authorityCurrent:()=>authorized&&starts===1&&stops===0,onHealth:sink?.onHealth});
 producer=createOpiWireProducer({owner,authorizeClaim:x=>proofs.has(x.proof),onCleanup:integration.onCleanup});
 const r=await owner.start({context:ctx,proof});if(!r.ok)throw Error(r.reasonCode);binding=r.binding;
 return {getBinding:()=>authorized?binding:null,getHealth:owner.getHealth,getCleanup:producer.getCleanup,
 connectView:x=>{if(!integration.authorizeClaim(x))return null;const v=producer.connect({...x,proof:issue(),verifyErasure:(m,i)=>integration.verifyErasure(m,i)});return v&&Object.freeze({receive:v.receive,ready:v.ready,erasureVerified:v.erasureVerified,disconnect:v.disconnect})},
 action(b,t,op,p,details){if(!integration.authorizeAction(b,op,p,details))return false;const v=producer.get(t);if(!v)return false;const q=issue();if(op==="commit")return v.commit(q);if(op==="rollback")return v.rollback(q);if(op==="confirmedClose")return v.confirmedClose(q);if(op==="requestErasure")return v.requestErasure(q);if(op==="verifyRemoval")return v.verifyRemoval();return false}};
},mountEmbedded:x=>mountTraEmbedded({...x,readContext:()=>placement.snapshot(),initial:x.initial??{x:40,y:100,w:420,h:280}}),onState:x=>stage=x.stage});
entry=createCallPresentation({source:bridge,readScope,getHost:bridge.prepareHost});
document.getElementById("bind").onclick=async e=>{if(await bridge.bindExisting(e)){await entry.prepare();menu.connect()}};
window.fixtureState=()=>{const h=document.getElementById("signal-interpreter-transcript-view");return {starts,stops,stage,bridge:bridge.state(),menu:menu.state(),health:owner?.getHealth(),cleanup:producer?.getCleanup(),visible:document.visibilityState==="visible",rows:Array.from(roots.get(h)?.querySelectorAll(".text")||[]).map(x=>x.textContent)}};
document.getElementById("maximize").onclick=e=>void bridge.maximize(e);
window.fixturePlacementDenied=x=>{placementDenied=x===true;publish()};
window.fixtureRetire=()=>{epoch={};placement.invalidate()};
window.fixtureReady=true;
