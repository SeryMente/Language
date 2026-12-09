import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {pathToFileURL} from 'node:url';import {MessageChannel} from 'node:worker_threads';
const [d]=process.argv.slice(2),p=path.join(d,'SignalInterpreter'),sha=b=>createHash('sha256').update(b).digest('hex'),read=(x,f)=>fs.readFileSync(path.join(x,f));
const aq=read(d,'RECIBO-ADQUISICION-C06.json');assert.equal(sha(aq),'f5c8768cb94f9febd9a3b5f36db8d0d946ea9009e64adf2290ce061c52a1f463');const a=JSON.parse(aq);assert.equal(sha(read(d,'owner-signals.mjs')),a.obsModule);assert.equal(sha(read(p,'payload-sha256.json')),a.inventory);for(const [f,h] of Object.entries(a.paths))assert.equal(sha(read(p,f)),h,f);
process.chdir(p);
const load=async(f,marker)=>{const s=read(p,f).toString(),i=s.indexOf(marker);assert.ok(i>=0);return (await import('data:text/javascript;base64,'+Buffer.from(s.slice(0,i)+'\nexport {harness};').toString('base64'))).harness;};
const H=await load('tools/presence-guard-test.mjs','const h=harness();'),C=await load('tools/presence-connect-test.mjs','let h=harness();'),imp=f=>import(pathToFileURL(path.join(p,f)).href);
const {createOpiViewOwner}=await imp('extension/tra-opi/session-view-owner.mjs'),{createOpiWireProducer}=await imp('extension/tra-opi/view-wire.mjs'),{createTabOwner}=await imp('extension/ove-ui/tab-owner.mjs'),{mountTabView}=await imp('extension/ove-ui/transcript-tab.mjs'),{createOwnerSignals,projectOwnerSignals}=await import(pathToFileURL(path.join(d,'owner-signals.mjs')).href);
const tick=()=>new Promise(r=>setImmediate(r));
async function until(f,name){const limit=performance.now()+2500;while(performance.now()<limit){if(f())return;await tick();}throw Error('fixture timeout: '+name);}
const cases=['pending-purge-independent','verified-purge-removal-inflight','forged-port-denied','restart-before-release','second-removal','failed-purge-health-and-stale-epoch'],rows=[];
async function scenario(mode){
 const context={callId:'fixture-old-call',tabId:7,documentId:'fixture-old-doc',callStartedAt:'2026-12-09T00:00:00Z'},proof={isTrusted:true,explicitStart:true};
 let epoch={},clock=1,authority=true;const signals=createOwnerSignals({readContext:()=>({authorized:authority,epoch}),clock:()=>clock++});const callbacks=signals.bind();
 let stops=0,oldTimer=0;const timers=new Map();
 const owner=createOpiViewOwner({startController:async()=>({binding:{...context,sessionId:'fixture-old-session'},snapshot:()=>({state:'active',rows:[{id:'fixture-row',text:'synthetic marker',role:'LEP',language:'es'}],gaps:[],microphonePaused:false}),stop:()=>stops++,assignRole:()=>true}),authorizeStart:()=>true,authorizeView:(_b,_op,p)=>p===proof,authorityCurrent:()=>true,onHealth:callbacks.onHealth,setTimer:f=>{timers.set(++oldTimer,f);return oldTimer},clearTimer:id=>timers.delete(id)});
 const started=await owner.start({context,proof});assert.ok(started.ok);const b=started.binding;
 let g=H({}, {}, undefined,true);g.setNow(null);const h=C();let auths=0,validates=0,releases=0,ids=[],restarted=false;
 const token='fixture_view_token_123456',pageUrl='chrome-extension://id/extension/ove-ui/transcript-tab.html';
 const sender={id:'id',frameId:0,tab:{id:88},url:pageUrl+'#'+token,documentId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',documentLifecycle:'active'};
 let tab=null,removals=0,removedNotice=null,exists=true,receivedPort=null,forgedAccepted=null,remoteErased=false,hold=true,held=null,subscriber=null,disconnect=null,view=null,mounted=null;
 const listeners={removed:new Set(),updated:new Set()},evt=k=>({addListener:f=>listeners[k].add(f),removeListener:f=>listeners[k].delete(f)});
 const tabs={onRemoved:evt('removed'),onUpdated:evt('updated'),create:async x=>{tab={id:88,...x};g.chrome.tabs.onCreated.emit(tab);return {...tab};},get:async id=>{if(id!==88||!tab)throw Error('No tab with id: '+id);return {...tab};},update:async(id,x)=>{assert.equal(id,88);assert.ok(tab);Object.assign(tab,x);g.chrome.tabs.onUpdated.emit(id,{status:'complete'},tab);return {...tab};},remove:async id=>{assert.equal(id,88);assert.ok(tab);assert.ok(view.erasureVerified(),'physical close requires verified erasure in fixture coordinator');tab=null;exists=false;removals++;g.chrome.tabs.onRemoved.emit(id,{windowId:12,isWindowClosing:false});for(const fn of listeners.removed)fn(id);}};
 const tabOwner=createTabOwner({tabs,runtimeId:'id',pageUrl,authorize:async()=>true,verifyReady:async()=>view?.ready()===true,tokenFactory:()=>token,notifyRemoved:x=>removedNotice=x,timeoutMs:2000});
 const actual=new MessageChannel(),wrong=new MessageChannel(),ports=[actual.port1,actual.port2,wrong.port1,wrong.port2];
 const body={childNodes:[],isConnected:true,hidden:false,replaceChildren(){this.childNodes=[];}},button={disabled:true,addEventListener(){},removeEventListener(){}},status={textContent:''},win={closed:false,addEventListener(){},removeEventListener(){}};
 const doc={getElementById:n=>({transcript:body,minimize:button,status}[n]??null),defaultView:win};
 const renderer=()=>({render:s=>{body.childNodes=s.rows.map(x=>({marker:x.id}));return true},clear:()=>{body.replaceChildren();remoteErased=true;return true}});
 const producer=createOpiWireProducer({owner,authorizeClaim:x=>x.identity===sender,nonceFactory:()=>'nonce_fixture_123456789',setTimer:f=>{timers.set(++oldTimer,f);return oldTimer},clearTimer:id=>timers.delete(id)});
 let portErr=null,wireCount=0,clientCount=0;
 const receive=(port,m)=>{try{receivedPort=port;if(port!==actual.port1){forgedAccepted=false;return;}wireCount++;const ok=view.receive(m);if(m.op==='purged')assert.ok(ok,'exact ACK accepted');}catch(e){portErr=e;}finally{receivedPort=null;}};
 actual.port1.on('message',m=>receive(actual.port1,m));wrong.port1.on('message',m=>receive(wrong.port1,m));
 actual.port2.on('message',m=>{try{clientCount++;if(m.type==='purge'&&hold){held=m;return;}subscriber?.(m);}catch(e){portErr=e;}});
 const transport={send:m=>{actual.port2.postMessage(m);return true},subscribe:f=>{subscriber=f;return()=>{subscriber=null}},onDisconnect:f=>{disconnect=f;return()=>{disconnect=null}},close:()=>{}};
 function health(){return projectOwnerSignals(callbacks.snapshot({readHealth:()=>owner.getHealth()}));}
 async function deliverPurge(){hold=false;await until(()=>held!==null,'purge reaches real client port');const m=held;held=null;subscriber?.(m);await until(()=>view.erasureVerified()||portErr,'purged ACK reaches host');if(portErr)throw portErr;assert.equal(body.childNodes.length,0);assert.equal(button.disabled,true);}
 async function closeVerified(){assert.ok(view.erasureVerified());const k=await tabOwner.close(b,{tabId:88,viewToken:token});assert.equal(k.closed,true);assert.equal(removedNotice.closed,true);assert.equal(view.verifyRemoval(),true);}
 try{
  const opening=tabOwner.open(b,proof);await until(()=>tab!==null,'owned tab created');assert.equal((await tabOwner.claim(sender,token)).ok,true);
  view=producer.connect({binding:b,viewToken:token,kind:'TAB',identity:sender,proof,send:m=>{actual.port1.postMessage(m);return true},purge:()=>!exists,verifyErasure:(_r,identity)=>receivedPort===actual.port1&&identity.identity===sender&&remoteErased&&body.childNodes.length===0});
  assert.ok(view);let readyCheck=null;mounted=mountTabView({doc,binding:b,viewToken:token,transport,createRenderer:renderer,onMinimize:async()=>false,onReady:r=>{readyCheck=tabOwner.ready(sender,r);}});
  assert.equal((await opening).ok,true);assert.equal(await readyCheck,true);assert.equal(view.commit(proof),true);assert.equal(body.childNodes.length,1);assert.equal(remoteErased,false);
  await g.guard.arm(60);await g.intervals[1]();h.ctx.presenceState=g.guard.snapshot();h.ctx.chrome.runtime.id='id';h.ctx.performance={now:()=>0};
  assert.equal(view.requestErasure(proof),true);await until(()=>held!==null,'purge queued');assert.equal(view.erasureVerified(),false);assert.equal(producer.hasPendingErasure(),true);
  if(mode==='forged-port-denied'){
   wrong.port2.postMessage({op:'purged',binding:b,viewToken:token,generation:b.generation,nonce:held.nonce});
   await until(()=>forgedAccepted===false,'wrong port receipt delivered');assert.equal(view.erasureVerified(),false);assert.equal(producer.hasPendingErasure(),true);assert.equal(body.childNodes.length,1);
  }
  if(mode==='failed-purge-health-and-stale-epoch'){
   owner.revoke();assert.equal(stops,1);assert.equal(owner.getHealth().stage,'VIEW_CLEANUP_UNVERIFIED');assert.equal(health().view.stage,'VIEW_CLEANUP_UNVERIFIED');assert.equal(health().media,'UNKNOWN');assert.equal(producer.hasPendingErasure(),true);
  }
  if(['verified-purge-removal-inflight','restart-before-release','second-removal'].includes(mode))await deliverPurge();
  g.chrome.tabs.sendMessage=async(_,m)=>{h.ctx.revokedAuthorizationRequestId=m.requestId;};
  h.ctx.chrome.runtime.sendMessage=async m=>{
   if(m.type==='SIGNAL_PRESENCE_AUTHORIZE'){auths++;ids.push(m.requestId);const grant=await g.message(m,g.sender);assert.ok(grant.ok);
    if(auths===1&&['verified-purge-removal-inflight','restart-before-release','second-removal'].includes(mode))await closeVerified();
    if(auths===2&&mode==='second-removal')g.chrome.tabs.onRemoved.emit(89,{windowId:12,isWindowClosing:false});return grant;
   }
   if(m.type==='SIGNAL_PRESENCE_VALIDATE'){validates++;return g.message(m,g.sender);}
   if(m.type==='SIGNAL_PRESENCE_RELEASE'){releases++;if(mode==='restart-before-release'&&releases===1){const old=g;const n=H({...old.data},{...old.sessionData},undefined,true);n.setNow(null);await n.message({type:'SIGNAL_PRESENCE_STATUS'},n.popupSender);g=n;restarted=true;}return g.message(m,g.sender);}
   throw Error('unexpected RPC '+m.type);
  };
  await h.ctx.run();await tick();if(portErr)throw portErr;
  const expectedClick=['restart-before-release','second-removal'].includes(mode)?0:1,expectedAuth=['verified-purge-removal-inflight','second-removal'].includes(mode)?2:1;
  assert.equal(h.clicks(),expectedClick,mode+' clicks');assert.equal(auths,expectedAuth,mode+' grants');assert.equal(new Set(ids).size,ids.length);
  assert.equal(h.events().filter(x=>x.action==='CONNECT_CLICKED').length,expectedClick);assert.equal(stops,mode==='failed-purge-health-and-stale-epoch'?1:0);
  if(!view.erasureVerified()){assert.equal(producer.hasPendingErasure(),true);await deliverPurge();}
  if(!removals)await closeVerified();
  if(mode==='failed-purge-health-and-stale-epoch'){epoch={};const fresh=signals.bind();assert.equal(callbacks.onHealth(owner.getHealth()),false);const snapshot=projectOwnerSignals(fresh.snapshot());assert.equal(snapshot.view,null);assert.equal(snapshot.media,'UNKNOWN');}
  assert.equal(producer.hasPendingErasure(),false);assert.equal(removals,1);assert.equal(body.childNodes.length,0);assert.equal(view.erasureVerified(),true);
  return {mode,status:'PASS',clicks:h.clicks(),auths,validates,releases,removals,restarted,forgedDenied:forgedAccepted===false,portMessages:{host:wireCount,client:clientCount},cleanup:producer.getCleanup(),stops,qualification:'Node MessageChannel transport, injected tab identity/API and DOM/renderer; no live Chrome authorization'};
 }finally{try{mounted?.dispose()}catch{}try{owner.revoke()}catch{}tabOwner.dispose();for(const p of ports)p.close();}
}
for(const mode of cases){try{rows.push(await scenario(mode));}catch(e){rows.push({mode,status:'FAIL',error:String(e.stack||e).slice(0,1400)});}}
for(const [f,h] of Object.entries(a.paths))assert.equal(sha(read(p,f)),h,f);
const out={status:rows.every(x=>x.status==='PASS')?'PASS':'FAIL',passed:rows.filter(x=>x.status==='PASS').length,total:rows.length,rows,acquisition:sha(aq),inventory:a.inventory,obsModule:a.obsModule,scope:'Actual Node MessageChannel with injected transport authority, tab API, DOM/renderer, virtual AC budget. Exact TRA owner/wire, OVE tab-owner/mountTabView, AC guard/content, OBS owner-signals. Not Chrome ports, real erasure, user text/audio, timing or release.'};const v=Buffer.from(JSON.stringify(out,null,2)+'\n');const f=path.join(d,'RECIBO-PRUEBAS-C06.json');fs.writeFileSync(f,v,{flag:'wx'});assert.ok(fs.readFileSync(f).equals(v));console.log(JSON.stringify({...out,receipt:sha(v)}));if(out.status!=='PASS')process.exitCode=2;