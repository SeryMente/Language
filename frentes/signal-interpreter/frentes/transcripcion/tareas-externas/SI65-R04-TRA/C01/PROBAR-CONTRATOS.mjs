import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";
import {createOpiViewOwner} from "./DELTA/extension/tra-opi/session-view-owner.mjs";
import {createCoordinator,MODE} from "./FIXTURE/coordinator.mjs";
const read=p=>fs.readFileSync(new URL("./FIXTURE/"+p,import.meta.url),"utf8");
const ctx={callId:"synthetic-call",documentId:"synthetic-doc",tabId:4,callStartedAt:"2026-12-09T00:00:00Z"};
const binding={...ctx,sessionId:"synthetic-session"};
const proof={isTrusted:true,explicitStart:true,explicitStop:true,allowed:true};
const rows=[{id:"a",text:"Hola",role:"CLIENTE",language:"es",startMs:0,endMs:10},{id:"b",text:"Hello",role:"INTÉRPRETE",language:"en",startMs:10,endMs:20}];
const snapshot={state:"active",rows,gaps:[],microphonePaused:false,pending:0};
function broker(endpoint){
 let fetchCalls=0,contextReads=0,topologyReads=0;
 const realm=vm.createContext({URL,Date,AbortController,setTimeout,clearTimeout,fetch:async()=>{fetchCalls++;throw Error("network prohibited")}});
 vm.runInContext(read("protocol.js"),realm);vm.runInContext(read("live-broker.js"),realm);
 return {b:realm.SignalOpiLiveBroker.createOpiLiveBroker({endpoint,readContext:async()=>{contextReads++;throw Error("context unavailable")},inspectTopology:async()=>{topologyReads++;throw Error("topology unavailable")}}),counts:()=>({fetchCalls,contextReads,topologyReads})};
}
test("installed .64 endpoint is null; actual broker status is not configured; no network",()=>{
 assert.match(read("background.js"),/const MSI_OPI_RELAY_ENDPOINT = null;/);
 const {b,counts}=broker(null);
 assert.equal(b.status(4).configured,false);assert.equal(b.status(4).active,false);
 assert.equal(b.installGrant(4,"synthetic-only").reasonCode,"provider-unconfigured");
 assert.deepEqual(counts(),{fetchCalls:0,contextReads:0,topologyReads:0});
});
test("HTTPS mock config without grant is not active; no network",()=>{const {b,counts}=broker("https://example.invalid/relay");assert.equal(b.status(4).configured,true);assert.equal(b.status(4).grantAvailable,false);assert.equal(b.status(4).active,false);assert.deepEqual(counts(),{fetchCalls:0,contextReads:0,topologyReads:0})});
test("unsafe endpoint forms rejected by exact base broker",()=>{for(const endpoint of ["http://example.invalid/relay","https://user:pass@example.invalid/relay","https://example.invalid/relay?q=1","https://example.invalid/relay#x"]){const {b,counts}=broker(endpoint);assert.equal(b.status(4).configured,false);assert.equal(counts().fetchCalls,0)}});
test("legacy remains fail-closed; no legacy reactivation",()=>{const realm=vm.createContext({});vm.runInContext(read("transcription-disabled.js"),realm);assert.equal(realm.SignalCaptionBridge.start(),false);assert.equal(realm.SignalCaptionBridge.getStatus().reasonCode,"transcription-temporarily-disabled")});
async function pair(){
 let starts=0,stops=0,tabId=22,serial=0,tab=null,embedded=null,pending=null,viewRows={},rejectOpen=false,rejectHide=false,rejectClose=false,callbacks;
 const owner=createOpiViewOwner({startController:async x=>{starts++;callbacks=x;return {binding,snapshot:()=>snapshot,assignRole:()=>false,stop:()=>stops++}},authorizeStart:()=>true,authorizeView:(_b,_op,p)=>p?.isTrusted===true&&p.allowed,authorityCurrent:()=>true});
 const started=await owner.start({context:ctx,proof});assert.equal(started.ok,true);
 function stage(mode){
   let latest,ref;
   const a=owner.attach({binding,mode,proof,deliver:p=>{latest=p;viewRows[mode]=p.snapshot.rows;if(ref)ref.ack(p.sequence);return true},purge:()=>{delete viewRows[mode];return true}});
   assert.equal(a.ok,true);ref=a.handle;ref.ack(latest.sequence);assert.equal(ref.ready(),true);return ref;
 }
 const ack=extra=>({ok:true,binding,...extra});
 const adapter={
 authorizeView:async(b,c,p)=>p.isTrusted&&p.allowed&&b.sessionId===binding.sessionId?ack({}):{ok:false},
 showEmbedded:async()=>{const a=stage("EMBEBIDO");if(tab)pending=a;else{assert.equal(a.commit(proof).ok,true);embedded=a}return ack({shown:true})},
 hideEmbedded:async()=>{if(rejectHide)return {ok:false};if(pending&&tab){assert.equal(pending.commit(proof).ok,true);tab.handle=pending;pending=null;embedded=null}else if(embedded){assert.equal(embedded.detach(proof),true);embedded=null}return ack({hidden:true})},
 clearEmbedded:()=>{if(pending&&!tab?.handle){pending.rollback(proof);pending=null}else if(pending&&tab?.handle){pending.rollback(proof);pending=null}if(embedded){embedded.detach(proof);embedded=null}delete viewRows.EMBEBIDO},
 openOwnedTab:async()=>{if(rejectOpen)return {ok:false};const a=stage("PESTANA");pending=a;tab={tabId:++tabId,viewToken:"synthetic-"+(++serial),handle:null};return ack({tabId:tab.tabId,viewToken:tab.viewToken,ready:true})},
 closeOwnedTab:async(_b,t)=>{if(!tab||t.tabId!==tab.tabId||t.viewToken!==tab.viewToken||rejectClose)return {ok:false};
   if(pending&&tab.handle){assert.equal(pending.commit(proof).ok,true);embedded=pending;pending=null}
   else if(pending&&!tab.handle){pending.rollback(proof);pending=null}
   else if(tab.handle){assert.equal(tab.handle.detach(proof),true)}
   const out=ack({tabId:tab.tabId,viewToken:tab.viewToken,closed:true});tab=null;delete viewRows.PESTANA;return out
 }
 };
 const coordinator=createCoordinator(adapter,binding);
 return {owner,coordinator,viewRows,counts:()=>({starts,stops}),rejectOpen:()=>rejectOpen=true,rejectHide:()=>rejectHide=true,rejectClose:()=>rejectClose=true,finish:()=>callbacks.onStop("identity-lost")};
}
test("exact OVE C01 coordinator plus TRA owner: five round trips preserve single engine and text",async()=>{const f=await pair();assert.equal((await f.coordinator.action("restore",proof)).state.mode,MODE.EMBEDDED);for(let i=0;i<5;i++){const a=await f.coordinator.action("maximize",proof);assert.equal(a.ok,true);assert.equal(a.state.mode,MODE.TAB);assert.deepEqual(f.viewRows.PESTANA,rows);assert.equal(f.viewRows.EMBEBIDO,undefined);const b=await f.coordinator.action("minimize",proof);assert.equal(b.ok,true);assert.equal(b.state.mode,MODE.EMBEDDED);assert.deepEqual(f.viewRows.EMBEBIDO,rows);assert.equal(f.viewRows.PESTANA,undefined)}assert.deepEqual(f.counts(),{starts:1,stops:0});f.finish();assert.deepEqual(f.viewRows,{})});
test("exact OVE C01 coordinator: open error preserves previous view",async()=>{const f=await pair();await f.coordinator.action("restore",proof);f.rejectOpen();const r=await f.coordinator.action("maximize",proof);assert.equal(r.ok,false);assert.equal(r.state.mode,MODE.EMBEDDED);assert.deepEqual(f.viewRows.EMBEBIDO,rows);assert.deepEqual(f.counts(),{starts:1,stops:0})});
test("exact OVE C01 coordinator: hide failure rolls back candidate",async()=>{const f=await pair();await f.coordinator.action("restore",proof);f.rejectHide();const r=await f.coordinator.action("maximize",proof);assert.equal(r.ok,false);assert.equal(r.state.mode,MODE.EMBEDDED);assert.deepEqual(f.viewRows.EMBEBIDO,rows);assert.equal(f.viewRows.PESTANA,undefined);assert.deepEqual(f.counts(),{starts:1,stops:0})});
test("exact OVE C01 coordinator: failed tab close preserves tab and removes candidate",async()=>{const f=await pair();await f.coordinator.action("restore",proof);await f.coordinator.action("maximize",proof);f.rejectClose();const r=await f.coordinator.action("minimize",proof);assert.equal(r.ok,false);assert.equal(r.state.mode,MODE.TAB);assert.deepEqual(f.viewRows.PESTANA,rows);assert.equal(f.viewRows.EMBEBIDO,undefined);assert.deepEqual(f.counts(),{starts:1,stops:0})});
test("exact OVE C01 coordinator: close and reopen view without another start",async()=>{const f=await pair();await f.coordinator.action("restore",proof);assert.equal((await f.coordinator.action("close",proof)).state.mode,MODE.CLOSED);assert.deepEqual(f.viewRows,{});assert.equal((await f.coordinator.action("restore",proof)).state.mode,MODE.EMBEDDED);assert.deepEqual(f.viewRows.EMBEBIDO,rows);assert.deepEqual(f.counts(),{starts:1,stops:0})});
