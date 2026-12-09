import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';
const target=process.argv[2];process.chdir(target);
const load=async(f,marker)=>{const s=fs.readFileSync(f,'utf8'),i=s.indexOf(marker);assert.ok(i>=0);return (await import('data:text/javascript;base64,'+Buffer.from(s.slice(0,i)+'\nexport {harness};').toString('base64'))).harness;};
const H=await load('tools/presence-guard-test.mjs','const h=harness();'),C=await load('tools/presence-connect-test.mjs','let h=harness();');const tick=()=>new Promise(r=>setImmediate(r)),rows=[];
// Exercise exact OVE tab-owner with injected TRA authority; this is not a production binding.
const {createTabOwner}=await import(pathToFileURL(path.join(target,'extension/ove-ui/tab-owner.mjs')).href);
const {validBinding}=await import(pathToFileURL(path.join(target,'extension/ove-ui/view-client.mjs')).href);
const binding={callId:'synthetic-call',tabId:7,documentId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',callStartedAt:'2023-11-14T22:13:20.000Z',sessionId:'synthetic-session',generation:1};
assert.ok(validBinding(binding),'fixture binding');
const trusted={isTrusted:true},pageUrl='chrome-extension://id/extension/ove-ui/transcript-tab.html',token='fixture-view-token-123456';
async function viewCase(mode){
 const g=H({}, {}, undefined,true),h=C();g.setNow(null);await g.guard.arm(60);await g.intervals[1]();h.ctx.presenceState=g.guard.snapshot();
 let active=mode!=='profile-denied',tab=null,createCount=0,removeCount=0,auths=0,validates=0,notice=null;
 const listeners={removed:new Set(),updated:new Set()},apiEvent=k=>({addListener:f=>listeners[k].add(f),removeListener:f=>listeners[k].delete(f)});
 const tabs={onRemoved:apiEvent('removed'),onUpdated:apiEvent('updated'),get:async id=>{if(tab?.id!==id)throw Error('No tab with id: '+id);return {...tab};},create:async opts=>{createCount++;tab={id:88,...opts};g.chrome.tabs.onCreated.emit(tab);return {...tab};},update:async(id,opts)=>{if(tab?.id!==id)throw Error('unknown tab');Object.assign(tab,opts);g.chrome.tabs.onUpdated.emit(id,{status:'complete'},tab);return {...tab};},remove:async id=>{assert.equal(id,88);removeCount++;tab=null;g.chrome.tabs.onRemoved.emit(id,{windowId:12,isWindowClosing:false});for(const f of listeners.removed)f(id);}};
 const owner=createTabOwner({tabs,runtimeId:'id',pageUrl,tokenFactory:()=>token,authorize:async()=>active,verifyReady:async()=>active,timeoutMs:300,notifyRemoved:x=>notice=x});
 const sender=()=>({id:'id',frameId:0,tab:{id:88},url:pageUrl+'#'+token,documentId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',documentLifecycle:'active'});
 async function open(){
  const p=owner.open(binding,trusted);
  for(let i=0;i<20&&!tab;i++)await tick();
  if(!tab)return p;
  assert.equal((await owner.claim(sender(),token)).ok,true);
  assert.equal(await owner.ready(sender(),{binding,viewToken:token,generation:1,sequence:1}),true);
  return p;
 }
 h.ctx.chrome.runtime.id='id';h.ctx.chrome.runtime.sendMessage=async m=>{
  if(m.type==='SIGNAL_PRESENCE_AUTHORIZE'){
   auths++;const grant=await g.message(m,g.sender);assert.ok(grant.ok);
   if(mode==='profile-denied'){const r=await open();assert.equal(r.ok,false);assert.equal(createCount,0);}
   if(mode==='old-view-cleanup-inflight'&&auths===1){assert.equal(await owner.revoke(binding),true);}
   return grant;
  }
  if(m.type==='SIGNAL_PRESENCE_VALIDATE'){validates++;return g.message(m,g.sender);}
  if(m.type==='SIGNAL_PRESENCE_RELEASE')return g.message(m,g.sender);
  throw Error('unexpected RPC '+m.type);
 };
 try{
  if(mode==='active-call'){h.route(true);assert.equal((await open()).ok,true);await h.ctx.run();assert.equal(auths,0);assert.equal(h.clicks(),0);assert.equal(await owner.revoke(binding),true);}
  else if(mode==='old-view-cleanup-inflight'){
   assert.equal((await open()).ok,true);active=false;await g.intervals[1]();await h.ctx.run();assert.equal(h.clicks(),1);assert.equal(auths,2);assert.equal(validates,2);assert.equal(removeCount,1);assert.equal(notice.closed,true);
  }else if(mode==='old-view-cleanup-before-offer'){
   assert.equal((await open()).ok,true);active=false;assert.equal(await owner.revoke(binding),true);await g.intervals[1]();await h.ctx.run();assert.equal(h.clicks(),1);
  }else {await h.ctx.run();assert.equal(h.clicks(),1);assert.equal(createCount,0);}
  return {label:'OVE-C02',mode,status:'PASS',clicks:h.clicks(),createCount,removeCount,auths,validates,qualification:'actual tab-owner source with injected authority and API events; not a product wiring test'};
 }finally{owner.dispose();}
}
for(const mode of ['profile-denied','active-call','old-view-cleanup-before-offer','old-view-cleanup-inflight']){try{rows.push(await viewCase(mode));}catch(e){rows.push({label:'OVE-C02',mode,status:'FAIL',error:String(e.stack||e).slice(0,1000)});}}


console.log(JSON.stringify(rows));if(rows.some(x=>x.status!=='PASS'))process.exitCode=2;