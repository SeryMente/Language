import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {createOpiViewOwner} from "./DELTA/extension/tra-opi/session-view-owner.mjs";
import {createOpiWireProducer} from "./DELTA/extension/tra-opi/view-wire.mjs";
import {createOpiSemanticRenderer} from "./DELTA/extension/tra-opi/semantic-renderer.mjs";
import {createViewClient} from "./FIXTURE/view-client.mjs";
const context={callId:"synthetic-call",documentId:"synthetic-doc",tabId:4,callStartedAt:"2026-12-09T00:00:00Z",ok:true};
const rawBinding={callId:context.callId,documentId:context.documentId,tabId:context.tabId,callStartedAt:context.callStartedAt,sessionId:"synthetic-session"};
const proof={isTrusted:true,explicitStart:true,explicitStop:true,allowed:true};
const rows=[{id:"one",role:"POR IDENTIFICAR",language:"es",text:"<script>literal</script>",startMs:0,endMs:20},{id:"two",role:"INTÉRPRETE",language:"en",text:"hello",startMs:20,endMs:40}];
const snapshot={state:"active",rows,gaps:[],microphonePaused:false};
class El{
 constructor(doc,tag){this.ownerDocument=doc;this.tagName=tag;this.childNodes=[];this.dataset={};this.textContent="";this.handlers={}}
 appendChild(x){if(x.tagName==="#fragment"){this.childNodes.push(...x.childNodes);x.childNodes=[]}else this.childNodes.push(x);return x}
 append(...x){for(const n of x)this.appendChild(n)}
 replaceChildren(...x){this.childNodes=[];this.append(...x)}
 setAttribute(){}
 addEventListener(n,fn){this.handlers[n]=fn}
 set innerHTML(x){throw Error("HTML interpretation forbidden")}
}
function dom(){const doc={createElement:tag=>new El(doc,tag),createDocumentFragment:()=>new El(doc,"#fragment")};return doc.createElement("div")}
async function setup(){
 let starts=0,stops=0,events,serial=0;
 const owner=createOpiViewOwner({startController:async x=>{events=x;starts++;return {binding:rawBinding,snapshot:()=>snapshot,assignRole:()=>true,stop:()=>stops++}},authorizeStart:()=>true,authorizeView:(_b,_op,p)=>{console.log("AUTH",_op,p===proof,_b.generation);return p===proof},authorityCurrent:()=>true});
 const r=await owner.start({context,proof});assert.equal(r.ok,true);
 const producer=createOpiWireProducer({owner,authorizeClaim:x=>x.identity==="fixture-attested"&&x.proof===proof});
 function connect(kind,{identity="fixture-attested",binding=r.binding,token="synthetic_token_"+String(++serial).padStart(4,"0")}={}){
   const host=dom(),renderer=createOpiSemanticRenderer(host);let listener,disc,ready=null,verifiedRemoval=false,view;
   view=producer.connect({binding,viewToken:token,kind,identity,proof,send:m=>{console.log("TX",m.type,m.sequence,m.generation);listener?.(m);return true},purge:()=>kind==="TAB"?verifiedRemoval:renderer.clear()});
   if(!view)return {view:null,token};
   const transport={send:m=>{const x=view.receive(m);console.log("RX",m.op,m.sequence,m.generation,x);return x},subscribe:fn=>{listener=fn;return()=>listener=null},onDisconnect:fn=>{disc=fn;return()=>disc=null},close:()=>view.disconnect()};
   const client=createViewClient({binding,viewToken:token,kind,transport,renderer,isPresented:()=>host.childNodes.length>0,onReady:x=>{ready=x;console.log("READY",x.sequence)}});
   return {view,client,token,host,ready:()=>ready,confirmRemoval:()=>verifiedRemoval=true,disconnect:()=>{disc?.();view.disconnect()}};
 }
 return {owner,producer,binding:r.binding,connect,counts:()=>({starts,stops}),emit:s=>events.onSnapshot(s)};
}
test("exact OVE C02 client renders real TRA producer; same generation and first ACK before ready",async()=>{
 const f=await setup();try{const v=f.connect("EMBEDDED");const a=v.client.attach();console.log("ATTACH_STATE",a,v.client.state(),v.view.ready());assert.equal(a,true);assert.equal(v.client.state().ready,true);assert.equal(v.view.ready(),true);assert.equal(v.ready().generation,f.binding.generation);assert.equal(v.view.commit(proof),true);assert.equal(v.host.childNodes[0].childNodes[1].textContent,rows[0].text);assert.equal(v.host.childNodes[0].dataset.opiRole,"POR IDENTIFICAR");assert.equal(v.host.childNodes[1].dataset.opiRole,"INTÉRPRETE")}finally{f.owner.revoke()}
});
test("five full transfers preserve real renderer, producer and client; authenticated tab close never stops ASR",async()=>{
 const f=await setup();try{
 let embedded=f.connect("EMBEDDED");embedded.client.attach();assert.equal(embedded.view.commit(proof),true);
 for(let i=0;i<5;i++){
   const tab=f.connect("TAB");assert.equal(tab.client.attach(),true);assert.equal(tab.view.ready(),true);assert.equal(tab.view.commit(proof),true);assert.equal(embedded.host.childNodes.length,0);assert.equal(tab.host.childNodes[1].childNodes[1].textContent,"hello");
   const next=f.connect("EMBEDDED");assert.equal(next.client.attach(),true);assert.equal(next.view.ready(),true);assert.equal(tab.view.expectClose(),true);tab.client.close();tab.confirmRemoval();assert.equal(next.view.commit(proof),true);assert.equal(tab.host.childNodes.length,0);assert.equal(next.host.childNodes[0].childNodes[1].textContent,rows[0].text);embedded=next
 }
 assert.deepEqual(f.counts(),{starts:1,stops:0});assert.equal(embedded.client.close(),undefined);assert.equal(embedded.host.childNodes.length,0);assert.equal(f.counts().stops,0)
 }finally{f.owner.revoke()}
});
test("manual tab close is conditional on positive receipt; view reopen uses existing session",async()=>{
 const f=await setup();try{const t=f.connect("TAB");t.client.attach();assert.equal(t.view.commit(proof),true);t.client.close();assert.equal(f.counts().stops,0);t.confirmRemoval();assert.equal(t.view.confirmedClose(proof),true);const e=f.connect("EMBEDDED");e.client.attach();assert.equal(e.view.commit(proof),true);assert.equal(f.counts().starts,1);assert.equal(f.counts().stops,0)}finally{f.owner.revoke()}
});
test("unclaimed token, wrong generation, unsupported command and duplicate attach rejected",async()=>{
 const f=await setup();try{
 assert.equal(f.connect("TAB",{identity:"not-attested"}).view,null);
 const v=f.connect("EMBEDDED");assert.equal(v.client.attach(),true);assert.equal(v.view.commit(proof),true);
 const env={binding:f.binding,viewToken:v.token,generation:f.binding.generation};
 assert.equal(v.view.receive({...env,op:"start"}),false);assert.equal(v.view.receive({...env,op:"stop"}),false);assert.equal(v.view.receive({...env,op:"attach",kind:"EMBEDDED"}),false);assert.equal(v.view.receive({...env,generation:99,op:"detach"}),false);
 assert.equal(f.connect("TAB",{token:v.token}).view,null);assert.equal(f.counts().stops,0)
 }finally{f.owner.revoke()}
});
test("unknown tab disconnect fails closed rather than assume authorized manual closure",async()=>{
 const f=await setup();const t=f.connect("TAB");t.client.attach();assert.equal(t.view.commit(proof),true);t.disconnect();assert.equal(t.host.childNodes.length,0);assert.equal(f.counts().stops,1);assert.equal(f.owner.getHealth().stage,"VIEW_CLEANUP_UNVERIFIED")
});
test("renderer uses textContent, unknown attribution not invented; rejects duplicate rows and purges",()=>{
 const host=dom(),r=createOpiSemanticRenderer(host);assert.equal(r.render(snapshot),true);assert.equal(host.childNodes[0].childNodes[1].textContent,"<script>literal</script>");assert.equal(host.childNodes[0].dataset.opiRole,"POR IDENTIFICAR");const old=host.childNodes[0];assert.equal(r.render(snapshot),true);assert.equal(host.childNodes[0],old);assert.equal(r.render({...snapshot,rows:[rows[0],rows[0]]}),false);assert.equal(host.childNodes.length,0);assert.equal(r.render({...snapshot,rows:[]}),true);assert.match(host.childNodes[0].textContent,/no se infiere silencio/);assert.equal(r.clear(),true)
});
test("exact call-document R04 bootstrap refuses unauthenticated gesture and unconfigured broker before source or capture",async()=>{
 const docPath=new URL("./DELTA/extension/tra-opi/call-document.js",import.meta.url);
 const srcPath=new URL("./FIXTURE/source-context.js",import.meta.url);
 let connections=0,probes=0;const ev=()=>{const set=new Set();return {addListener:f=>set.add(f),removeListener:f=>set.delete(f),fire:x=>{for(const f of [...set])f(x)}}};
 const onMsg=ev(),onDisc=ev();
 const port={onMessage:onMsg,onDisconnect:onDisc,disconnect:()=>onDisc.fire(),postMessage:m=>{if(m.op==="availability")queueMicrotask(()=>onMsg.fire({id:m.id,ok:true,configured:false,grantAvailable:false,active:false}))}};
 const chrome={runtime:{id:"fixture",getURL:p=>new URL(p.replace("extension/tra-opi/","./FIXTURE/"),import.meta.url).href,sendMessage:async m=>{if(m.type==="SIGNAL_OPI_SOURCE_PROBE")probes++;return {...context}},onMessage:ev(),onConnect:ev(),connect:()=>{connections++;return port}},storage:{onChanged:ev()}};
 // Node VM only: fixture Event has controlled trusted flag; no real browser event or MIC.
 const sandbox={chrome,location:{origin:"https://app.cloudinterpreter.com",pathname:"/call/synthetic-call"},document:{},Event:class {constructor(trusted){this.isTrusted=trusted}},addEventListener:()=>{},removeEventListener:()=>{},console};
 const realm=vm.createContext(sandbox);vm.runInContext("window=globalThis;window.top=window;",realm);
 vm.runInContext(fs.readFileSync(srcPath,"utf8"),realm);
 const script=new vm.Script(fs.readFileSync(docPath,"utf8"),{filename:docPath.pathname,importModuleDynamically:vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER});
 script.runInContext(realm);
 const api=realm.SignalOpiCallDocument,adapter={authorizeClaim:()=>false,authorizeAction:()=>false};
 await assert.rejects(()=>api.getR04Host({}),/view-authority-required/);
 const host=await api.getR04Host(adapter);
 assert.equal((await host.start(new realm.Event(false))).ok,false);assert.equal(connections,0);
 const r=await host.start(new realm.Event(true));assert.equal(r.ok,false);assert.equal(r.reasonCode,"provider-unconfigured");assert.equal(connections,1);assert.equal(probes,0);assert.equal(host.getBinding(),null);
 await assert.rejects(()=>api.getR04Host({authorizeClaim:()=>true,authorizeAction:()=>true}),/integration-already-bound/)
});
