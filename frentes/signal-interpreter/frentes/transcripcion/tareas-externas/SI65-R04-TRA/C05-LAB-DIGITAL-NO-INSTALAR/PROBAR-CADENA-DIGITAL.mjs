// R08/R15 offline digital integration. No Chromium, actual devices, WebRTC,
// real provider, real calls or external network. Actual product modules are
// frozen from the exact C04 SHA; only the boundary APIs below are substitutes.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {createHash,randomBytes} from "node:crypto";
import "./FIXTURE/extension/tra-opi/protocol.js";
import "./FIXTURE/extension/tra-opi/live-broker.js";
import {startDocumentOpiSession,PORT} from "./FIXTURE/extension/tra-opi/live-controller.mjs";
import {createOpiViewOwner} from "./FIXTURE/extension/tra-opi/session-view-owner.mjs";
import {createOpiWireProducer} from "./FIXTURE/extension/tra-opi/view-wire.mjs";
import {createOpiSemanticRenderer} from "./FIXTURE/extension/tra-opi/semantic-renderer.mjs";
import {createViewClient} from "./FIXTURE/view-client.mjs";
import {createOpiGrantAuthority} from "./FIXTURE/tools/tra-opi/grant-authority.mjs";
import {createOpiRelayHandler} from "./FIXTURE/tools/tra-opi/relay-handler.mjs";
const P=globalThis.SignalOpiProtocol,B=globalThis.SignalOpiLiveBroker;
const origin="chrome-extension://ldpbjhobnfgmhdoehehdmnbhhjckebmj",endpoint="https://relay.invalid/opi";
const ctx={ok:true,callId:"synthetic-call",tabId:17,documentId:"synthetic-doc",callStartedAt:"2026-12-06T20:00:00Z",microphoneAllowed:true};
const pause=()=>new Promise(r=>setTimeout(r,5));
const hash=a=>createHash("sha256").update(Buffer.from(a.buffer,a.byteOffset,a.byteLength)).digest("hex");
async function until(fn,ms=6000){const end=Date.now()+ms;while(!fn()){if(Date.now()>end)throw Error("bounded fixture deadline");await pause()}}
function event(){const s=new Set();return {addListener:f=>s.add(f),removeListener:f=>s.delete(f),fire:(...a)=>{for(const f of [...s])f(...a)}}}
function pairedPort(){
 const ca=event(),ba=event(),cd=event(),bd=event();let dead=false;
 function disconnect(){if(dead)return;dead=true;queueMicrotask(()=>{cd.fire();bd.fire()})}
 return {client:{name:PORT,onMessage:ca,onDisconnect:cd,disconnect,postMessage:m=>{if(!dead)queueMicrotask(()=>!dead&&ba.fire(structuredClone(m)))}},
 broker:{name:PORT,sender:{id:"synthetic",frameId:0,documentId:ctx.documentId,tab:{id:ctx.tabId}},onMessage:ba,onDisconnect:bd,disconnect,postMessage:m=>{if(!dead)queueMicrotask(()=>!dead&&ca.fire(structuredClone(m)))}}}
}
let processorClass,currentProcessorPort;
globalThis.sampleRate=16000;globalThis.currentFrame=0;
globalThis.AudioWorkletProcessor=class{constructor(){this.port=currentProcessorPort}};
globalThis.registerProcessor=(name,C)=>{assert.equal(name,"msi-opi-pcm-window");processorClass=C};
vm.runInThisContext(fs.readFileSync(new URL("./FIXTURE/extension/tra-opi/pcm-worklet.js",import.meta.url),"utf8"),{filename:"exact-pcm-worklet.js"});
let outsideFetch=0;globalThis.fetch=async()=>{outsideFetch++;throw Error("all external network forbidden")};
let fakeAudio;
class Track extends EventTarget{
 constructor(id){super();this.id=id;this.kind="audio";this.readyState="live";this.enabled=true;this.muted=false;this.stopCalls=0}
 stop(){this.stopCalls++;throw Error("original track cannot be stopped")}
}
class MediaStream {constructor(tracks){this.tracks=tracks}}
class AudioContext extends EventTarget{
 constructor(opts){super();assert.equal(opts.sinkId.type,"none");assert.equal(opts.sampleRate,16000);this.sinkId={type:"none"};this.sampleRate=16000;this.state="suspended";this.currentTime=0;this.destination={fixture:true};this.audioWorklet={addModule:async()=>{}};this.gains=[];fakeAudio.contexts.push(this)}
 createMediaStreamSource(stream){assert.equal(stream.tracks.length,1);return {connect:n=>{n.track=stream.tracks[0]},disconnect(){}}}
 createGain(){const n={gain:{value:1},connect:()=>{assert.equal(n.gain.value,0)},disconnect(){}};this.gains.push(n);return n}
 async resume(){this.state="running"}
 async close(){this.state="closed"}
}
class AudioWorkletNode extends EventTarget{
 constructor(ctx,name,opts){super();assert.equal(name,"msi-opi-pcm-window");this.ctx=ctx;this.source=opts.processorOptions.source;this.frame=0;this.port={onmessage:null,postMessage:m=>queueMicrotask(()=>this.processor.port.onmessage?.({data:structuredClone(m)}))};
  const pp={onmessage:null,postMessage:(m,transfer=[])=>{const data=structuredClone(m,{transfer});if(data.wav)fakeAudio.transferred.push(data.wav);queueMicrotask(()=>this.port.onmessage?.({data}))}};
  currentProcessorPort=pp;this.processor=new processorClass(opts);currentProcessorPort=null;fakeAudio.lanes.set(this.source,this)}
 connect(){}
 disconnect(){}
}
Object.assign(globalThis,{AudioContext,AudioWorkletNode,MediaStream});
class El{
 constructor(doc,tag){this.ownerDocument=doc;this.tagName=tag;this.childNodes=[];this.dataset={};this.textContent="";this.handlers={}}
 appendChild(x){if(x.tagName==="#fragment"){this.childNodes.push(...x.childNodes);x.childNodes=[]}else this.childNodes.push(x);return x}
 append(...x){for(const n of x)this.appendChild(n)}
 replaceChildren(...x){this.childNodes=[];this.append(...x)}
 setAttribute(){}
 addEventListener(n,fn){this.handlers[n]=fn}
 set innerHTML(x){throw Error("HTML interpretation forbidden")}
}
function dom(){const d={createElement:t=>new El(d,t),createDocumentFragment:()=>new El(d,"#fragment")};return d.createElement("div")}
const fixtures={
 mic:{v:.125,lang:"en",text:"No, not 15 units.",start:.55,end:.75,role:P.ROLE.interpreter},
 "remote-1":{v:.25,lang:"es",text:"S\u00ed, cinco unidades.",start:.35,end:.45,role:P.ROLE.client},
 "remote-2":{v:.5,lang:"es",text:"No, quince unidades.",start:.45,end:.55,role:P.ROLE.lep}
};
const codeOfSample=x=>Math.round(x*(x<0?32768:32767));
function sample(source,i){return (i%2?-1:1)*fixtures[source].v}
const proof={isTrusted:true,explicitStart:true,explicitStop:true};
async function setup({configured=true,grant=true,mixed=false,rateLimit=false,holdProvider=false}={}){
 fakeAudio={contexts:[],lanes:new Map(),transferred:[],originalFrames:0,originalChanges:0,nonzeroOutput:0};
 const tracks=[new Track("M"),new Track("A"),...mixed?[]:[new Track("B")]];
 const sources=tracks.map((track,i)=>({id:i===0?"mic":"remote-"+i,kind:i===0?"microphone":"remote",track}));
 const meta=P.startMetadata({...ctx,sources:sources.map(s=>({id:s.id,kind:s.kind,trackId:s.track.id}))});
 let context={...ctx},topology={ok:true,micGuardActive:true,outgoingTrackIds:["M"],renderedTrackIds:mixed?["A"]:["A","B"]};
 let allowed=true,credentialReads=0,sourceReads=0,ports=0,preflights=0,uploads=0,providerCalls=0,attempted429=false,callback=null,ctl=null,serial=0;
 const stages=[],health=[],received=[],portCommands=[],allViews=[];
 let release;const providerGate=new Promise(r=>release=r);
 const authority=createOpiGrantAuthority({signingKey:randomBytes(32),readAuthority:async({binding:b})=>{
   if(!allowed||!P.sameStart(b,meta))return null;
   return {binding:meta,expiresAt:Date.now()+120000,captureAuthorized:true,providerAuthorized:true,processingAuthorized:true,zeroDataRetention:true,quotaConfirmed:true,sources:meta.sources.map((s,i)=>({...s,sourceVerified:true,roleVerified:i===0||!mixed,role:i===0?P.ROLE.interpreter:mixed?null:fixtures[s.id].role}))}
 }});
 const handler=createOpiRelayHandler({allowedOrigin:origin,...authority,getCredential:async()=>{credentialReads++;return "synthetic-fixture-key"},fetchImpl:async(url,init)=>{
   assert.equal(url,"https://api.groq.com/openai/v1/audio/transcriptions");providerCalls++;
   assert.equal(init.body.get("model"),"whisper-large-v3");assert.equal(init.body.get("temperature"),"0");assert.equal(init.body.get("response_format"),"verbose_json");
   assert.equal(init.body.get("language"),null);assert.equal(init.body.get("prompt"),null);
   const bytes=new DataView(await init.body.get("file").arrayBuffer());assert.equal(bytes.byteLength,219244);assert.equal(bytes.getUint32(40,true),219200);
   for(let i=0;i<5600;i++)assert.equal(bytes.getInt16(44+2*i,true),0);
   const first=bytes.getInt16(11244,true),source=Object.keys(fixtures).find(s=>first===codeOfSample(fixtures[s].v));assert.ok(source);
   for(let i=0;i<104000;i++)assert.equal(bytes.getInt16(11244+2*i,true),codeOfSample(sample(source,i)));
   received.push(source);
   if(rateLimit&&source==="remote-1"&&!attempted429){attempted429=true;return new Response("synthetic retry",{status:429,headers:{"Retry-After":"1"}})}
   if(holdProvider)await providerGate;
   const x=fixtures[source];return new Response(JSON.stringify({text:x.text,language:x.lang,segments:[{start:x.start,end:x.end,text:x.text}]}))
 }});
 const broker=B.createOpiLiveBroker({endpoint:configured?endpoint:null,readContext:async()=>{sourceReads++;return {...context}},inspectTopology:async()=>{sourceReads++;return {ok:true,context:{...context},topology}},fetchImpl:async(url,init)=>{
   assert.equal(url,endpoint);if(init.headers["Content-Type"]==="application/json")preflights++;else if(init.headers["Content-Type"]==="application/octet-stream")uploads++;
   const headers=new Headers(init.headers);headers.set("origin",origin);return handler(new Request(url,{...init,headers}))
 }});
 if(configured&&grant){const g=await authority.issueGrant(meta,{ttlMs:60000});assert.equal(broker.installGrant(ctx.tabId,g.token).ok,true)}
 const owner=createOpiViewOwner({authorizeStart:(c,p)=>p===proof&&c.callId===ctx.callId,authorizeView:(_b,_op,p)=>p===proof,authorityCurrent:()=>ctl?.isViewCurrent()===true,onHealth:h=>health.push(h),startController:async({signal,onSnapshot,onStop})=>{
   ctl=await startDocumentOpiSession({explicitStart:true,signal,openPort:()=>{ports++;const pair=pairedPort();broker.attach(pair.broker);const send=pair.client.postMessage;pair.client.postMessage=m=>{portCommands.push(m.op);send(m)};return pair.client},
    resolveSources:async()=>({ok:true,context:{...context},sources}),sourceStillCurrent:()=>context.ok&&topology.renderedTrackIds.every(id=>tracks.some(t=>t.id===id)),
    subscribeState:f=>{callback=f;return()=>callback=null},workletUrl:"fixture-only.js",onSnapshot,onStop,onTechnicalState:v=>stages.push(v)});
   return ctl
 }});
 const start=await owner.start({context:ctx,proof}),producer=createOpiWireProducer({owner,authorizeClaim:x=>x.proof===proof&&x.identity==="fixture-attested"});
 function attach(kind){
   const host=dom(),renderer=createOpiSemanticRenderer(host),token="fixture_token_"+String(++serial).padStart(4,"0");let listener,view;
   view=producer.connect({binding:start.binding,viewToken:token,kind,identity:"fixture-attested",proof,send:m=>{listener?.(m);return true},purge:renderer.clear});
   assert.ok(view);
   const c=createViewClient({binding:start.binding,viewToken:token,kind,renderer,transport:{send:m=>view.receive(m),subscribe:f=>{listener=f;return()=>listener=null},close:()=>view.disconnect()},isPresented:()=>host.childNodes.length>0});
   assert.equal(c.attach(),true);assert.equal(view.ready(),true);assert.equal(view.commit(proof),true);
   const v={host,view,c,rows:()=>host.childNodes.filter(n=>n.tagName==="article").map(n=>({role:n.dataset.opiRole,text:n.childNodes[1].textContent}))};allViews.push(v);return v
 }
 async function feed(source,total=104000){
   const node=fakeAudio.lanes.get(source);assert.ok(node);
   for(let k=0;k<total;){
     const n=Math.min(128,total-k),a=new Float32Array(n),out=new Float32Array(n).fill(1);
     for(let i=0;i<n;i++)a[i]=sample(source,node.frame+i);
     const before=hash(a);globalThis.currentFrame=node.frame;
     const ok=node.processor.process([[a]],[[out]]);assert.equal(ok,true);node.frame+=n;k+=n;fakeAudio.originalFrames+=n;
     if(hash(a)!==before)fakeAudio.originalChanges++;
     if(out.some(x=>x!==0))fakeAudio.nonzeroOutput++;
   }
   node.ctx.currentTime=Math.max(node.ctx.currentTime,node.frame/16000);await pause()
 }
 function mute(){context={...context,microphoneAllowed:false};callback?.({effectifState:{newValue:{...context,callSourceTabId:ctx.tabId,microphoneMuted:true,microphoneOutputMuted:true,microphoneMuteStatus:"applied",microphoneOutputStatus:"applied",microphoneOutputSenderCount:1,microphoneOutputTrackCount:1}}},"local");broker.refreshAll()}
 function noChanges(){assert.equal(fakeAudio.originalChanges,0);assert.equal(fakeAudio.nonzeroOutput,0);for(const t of tracks){assert.equal(t.stopCalls,0);assert.equal(t.enabled,true);assert.equal(t.readyState,"live")}assert.equal(outsideFetch,0)}
 function cleanup(){owner.revoke();ctl?.stop();release();noChanges();broker.closeTab(ctx.tabId)}
 return {start,owner,attach,feed,mute,cleanup,noChanges,stages,health,received,portCommands,tracks,release,revokePolicy:()=>allowed=false,replaceRemote:()=>topology={...topology,renderedTrackIds:["C","B"]},counts:()=>({ports,preflights,uploads,providerCalls,credentialReads,sourceReads,frames:fakeAudio.originalFrames,contexts:fakeAudio.contexts.length}),snapshot:()=>ctl?.snapshot(),lanes:()=>[...fakeAudio.lanes.keys()],active:()=>broker.status(ctx.tabId).active,erased:()=>fakeAudio.transferred.every(x=>new Uint8Array(x).every(v=>v===0)),allViews}
}
test("R08 complete offline PCM -> grant/broker/relay/Groq adapter -> engine -> OPI view; same content through five transfers",async()=>{
 const f=await setup();try{
 assert.equal(f.start.ok,true);let view=f.attach("EMBEDDED");
 assert.equal(view.rows().length,0);assert.deepEqual(f.stages.map(x=>x.stage),["AVAILABILITY","SOURCE_RESOLUTION","GRANT_PREFLIGHT","CAPTURE_START","ACTIVE"]);
 await f.feed("mic");await f.feed("remote-1");await f.feed("remote-2");
 await until(()=>f.snapshot()?.rows.length===3&&f.snapshot()?.pending===0);
 const expected=["remote-1","remote-2","mic"].map(s=>({role:fixtures[s].role,text:fixtures[s].text}));
 await until(()=>view.rows().length===3);assert.deepEqual(view.rows(),expected);assert.equal(f.snapshot().gaps.length,0);
 for(let i=0;i<5;i++){const previous=view;view=f.attach(i%2?"EMBEDDED":"TAB");assert.deepEqual(view.rows(),expected);assert.equal(previous.host.childNodes.length,0)}
 assert.equal(f.portCommands.filter(x=>x==="start").length,1);assert.equal(f.counts().providerCalls,3);assert.equal(f.counts().uploads,3);assert.equal(f.counts().contexts,1);assert.equal(f.counts().frames,312000);assert.equal(f.erased(),true);
 assert.equal(f.stages.filter(x=>x.stage==="RELAY_RESPONSE").length,3);for(const s of f.stages)assert.deepEqual(Object.keys(s).sort(),["reasonCode","stage"]);
 f.owner.revoke();assert.equal(view.host.childNodes.length,0);await until(()=>!f.active());f.noChanges()
 }finally{f.cleanup()}
});
test("R15 mixed remote remains unknown; only confirmed role changes, same literal text",async()=>{
 const f=await setup({mixed:true});try{assert.equal(f.start.ok,true);const v=f.attach("EMBEDDED");await f.feed("remote-1");await until(()=>f.snapshot()?.rows.length===1&&v.rows().length===1);
 assert.deepEqual(v.rows(),[{role:P.ROLE.unknown,text:fixtures["remote-1"].text}]);const row=f.snapshot().rows[0];
 assert.equal(v.view.assign(row.id,P.ROLE.lep,{}),false);assert.equal(v.view.assign(row.id,P.ROLE.lep,proof),true);
 await until(()=>v.rows()[0]?.role===P.ROLE.lep);assert.equal(v.rows()[0].text,row.text);assert.equal(f.counts().providerCalls,1)
 }finally{f.cleanup()}
});
test("R08 unavailable relay and no grant stop before sources or derivative graph",async()=>{
 for(const config of [{configured:false},{grant:false}]){const f=await setup(config);try{assert.equal(f.start.ok,false);assert.equal(f.start.reasonCode,config.configured===false?"provider-unconfigured":"grant-missing");assert.equal(f.counts().contexts,0);assert.equal(f.counts().providerCalls,0);assert.equal(f.counts().uploads,0);assert.equal(f.stages.at(-1).stage,"STOPPED");assert.equal(f.lanes().length,0)}finally{f.cleanup()}}
});
test("R08 429 exact bounded retry preserves one recognized row, opposite lane remains independent",async()=>{
 const f=await setup({rateLimit:true});try{assert.equal(f.start.ok,true);const v=f.attach("TAB");await f.feed("remote-1");await f.feed("mic");
 await until(()=>v.rows().some(x=>x.role===P.ROLE.interpreter));await until(()=>v.rows().length===2&&f.snapshot()?.pending===0);
 assert.equal(f.received.filter(s=>s==="remote-1").length,2);assert.equal(f.received.filter(s=>s==="mic").length,1);assert.equal(f.counts().providerCalls,3);
 assert.equal(v.rows().filter(x=>x.text===fixtures["remote-1"].text).length,1);assert.equal(f.snapshot().gaps.length,0);assert.ok(f.stages.some(s=>s.stage==="RELAY_FAILED"&&s.reasonCode==="provider-rate-limit"));assert.equal(f.erased(),true)
 }finally{f.cleanup()}
});
test("R08 MIC mute detaches derivative microphone only; authorized remote still produces text",async()=>{
 const f=await setup();try{assert.equal(f.start.ok,true);const v=f.attach("EMBEDDED");f.mute();await pause();await f.feed("remote-1");await until(()=>v.rows().length===1);assert.equal(v.rows()[0].role,P.ROLE.client);assert.equal(f.snapshot().microphonePaused,true);assert.deepEqual(f.received,["remote-1"]);assert.equal(f.tracks[0].enabled,true);assert.equal(f.counts().contexts,1)
 }finally{f.cleanup()}
});
test("R08 revoked independent server authority during provider response suppresses all late text and purges",async()=>{
 const f=await setup({holdProvider:true});try{assert.equal(f.start.ok,true);const v=f.attach("TAB");await f.feed("remote-1");await until(()=>f.counts().providerCalls===1);f.revokePolicy();f.release();
 await until(()=>!f.active()&&v.host.childNodes.length===0);assert.equal(f.snapshot(),null);assert.equal(f.counts().providerCalls,1);assert.equal(f.erased(),true);f.noChanges()
 }finally{f.cleanup()}
});
