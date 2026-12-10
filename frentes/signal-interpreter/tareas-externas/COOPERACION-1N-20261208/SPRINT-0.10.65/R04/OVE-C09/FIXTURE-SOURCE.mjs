import {createDocumentPresentation} from "./extension/ove-ui/document-presentation.mjs";
import {createOpiViewOwner} from "./extension/tra-opi/session-view-owner.mjs";
import {createOpiWireProducer} from "./extension/tra-opi/view-wire.mjs";
let ctx=await chrome.runtime.sendMessage({type:"fixture-context"}),feature=false,active=true,privacy=false,obs=true,globalVisible=true,starts=0,stops=0,checks=0,hostBuilds=0,attests=0,binding=null,owner=null,producer=null,sink=null,healthMode="DEGRADED",presentation=null;
const roots=new WeakMap(),attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const r=attach.call(this,o);roots.set(this,r);return r};
const earn=document.getElementById("earnings"),native=document.getElementById("native");
const rows=[{id:"a",role:"CLIENTE",language:"es",text:"FICTICIO_A",startMs:0,endMs:10},{id:"b",role:"LEP",language:"en",text:"FICTICIO_B",startMs:10,endMs:20},{id:"c",role:"INTÉRPRETE",language:"es",text:"FICTICIO_C",startMs:20,endMs:30}];
const subscribers=new Set(),healthProducer={getSnapshot:()=>({schema:"si-call-observation-health/v1",state:healthMode,capture:healthMode==="ACTIVE"?"LIVE":"UNKNOWN",localCustody:healthMode==="ACTIVE"?"VERIFIED":"UNKNOWN",remoteCustody:"UNKNOWN",sampleCommit:"UNKNOWN",coverage:{browser:"DIRECT"},expiresMonoMs:performance.now()+10000}),subscribe:f=>{subscribers.add(f);return()=>subscribers.delete(f)}};
const readCandidate=()=>({activeCall:active,callId:ctx.callId,callStartedAt:ctx.callStartedAt,featureEnabled:feature,observationEnabled:obs,overlaysEnabled:globalVisible,fullscreen:false,hidden:document.visibilityState!=="visible",privacy});
function rect(el){const r=el.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom}}
function publish(){
 if(!presentation)return;
 return presentation.publishLayout({viewport:{left:0,top:0,right:innerWidth,bottom:innerHeight},nativeRects:[rect(native)],earningsRect:rect(earn)});
}
function tick(){if(!presentation)return false;const ok=presentation.reconcile();if(ok)presentation.attachControls(earn);publish();return ok}
function schedule(){queueMicrotask(()=>{if(presentation){presentation.attachControls(earn);publish()}})}
presentation=createDocumentPresentation({doc:document,runtime:chrome.runtime,readCandidate,attest:async()=>{attests++;return chrome.runtime.sendMessage({type:"fixture-context"})},readProducer:()=>healthProducer,requestLayout:schedule,releaseLayout:()=>{},getHost:async integration=>{
 hostBuilds++;
 const proofs=new WeakSet(),issue=(x={})=>{const p=Object.freeze({isTrusted:true,allowed:true,...x});proofs.add(p);return p};
 owner=createOpiViewOwner({startController:async()=>{starts++;return {binding:{...ctx,sessionId:"fixture-session-"+starts},snapshot:()=>({state:"active",rows,gaps:[],microphonePaused:false}),stop:()=>{stops++;binding=null;return true},assignRole:()=>false}},authorizeStart:(c,p)=>proofs.has(p)&&c.callId===ctx.callId,authorizeView:(b,op,p)=>proofs.has(p),authorityCurrent:()=>active&&starts>stops,onHealth:x=>sink?.onHealth(x)});
 producer=createOpiWireProducer({owner,authorizeClaim:x=>proofs.has(x.proof),onCleanup:integration.onCleanup});
 return {
 checkAvailability:async e=>{if(!e.isTrusted)throw Error("untrusted");checks++;return {state:"PREFLIGHT_REQUIRED",reasonCode:null,captureVerified:false,providerVerified:false}},
 start:async e=>{if(!e.isTrusted)return {ok:false,reasonCode:"capture-permission"};sink=integration.bindObservation?.();const r=await owner.start({context:ctx,proof:issue({explicitStart:true})});if(r.ok)binding=r.binding;return r},
 stop:e=>!!e.isTrusted&&!!binding&&owner.stop({binding,proof:issue({explicitStop:true})})===true,
 getBinding:()=>active&&binding&&binding.callStartedAt===ctx.callStartedAt?binding:null,getHealth:owner.getHealth,getCleanup:producer.getCleanup,
 connectView:x=>{if(!integration.authorizeClaim(x))return null;const v=producer.connect({...x,proof:issue(),verifyErasure:(m,i)=>integration.verifyErasure(m,i)});return v&&Object.freeze({receive:v.receive,ready:v.ready,erasureVerified:v.erasureVerified,disconnect:v.disconnect})},
 action:(b,t,op,p,details)=>{if(!integration.authorizeAction(b,op,p,details))return false;const v=producer.get(t);if(!v)return false;const q=issue();if(op==="commit")return v.commit(q);if(op==="rollback")return v.rollback(q);if(op==="confirmedClose")return v.confirmedClose(q);if(op==="requestErasure")return v.requestErasure(q);if(op==="verifyRemoval")return v.verifyRemoval();return false}};
}});
function info(){
 const x=presentation.getStatus(),h=document.getElementById("signal-interpreter-transcript-view"),i=document.getElementById("signal-interpreter-observation-indicator");
 return {attests,checks,starts,stops,hostBuilds,feature,active,privacy,menu:x.menu,bridge:x.source,attested:x.attested,visible:document.visibilityState==="visible",controls:document.querySelectorAll(".si-r04-transcript-actions button").length,
  view:{exists:!!h,visible:!!h&&h.style.visibility==="visible",inert:h?.inert===true,rect:h?rect(h):null,rows:[...roots.get(h)?.querySelectorAll(".text")||[]].map(x=>x.textContent)},indicator:{exists:!!i,visible:!!i&&i.style.visibility==="visible",label:i?.getAttribute("aria-label")||null,rect:i?rect(i):null},native:rect(native),earnings:rect(earn),cleanup:producer?.getCleanup()??null}
}
window.fixtureState=info;
window.fixtureWorker=()=>chrome.runtime.sendMessage({type:"fixture-menu-state"});
window.fixtureFeature=v=>{feature=v===true;tick();return info()};
window.fixtureGlobal=v=>{globalVisible=v===true;tick();return info()};
window.fixturePrivacy=v=>{privacy=v===true;if(privacy)presentation.invalidateLayout();tick();return info()};
window.fixtureHealth=v=>{healthMode=v;for(const f of subscribers)f();return info()};
window.fixtureTick=tick;
window.fixtureNewCall=async()=>{active=false;tick();ctx=await chrome.runtime.sendMessage({type:"fixture-new-call"});active=true;tick();return true};
window.fixtureEnd=()=>{active=false;tick();return info()};
window.fixturePoint=()=>{const h=document.getElementById("signal-interpreter-transcript-view"),b=roots.get(h)?.querySelector('button[aria-label="Maximizar a pestaña"]'),r=b?.getBoundingClientRect();return r?{x:r.x+r.width/2,y:r.y+r.height/2}:null};
document.addEventListener("visibilitychange",tick);window.addEventListener("resize",tick);
tick();window.fixtureReady=true;
