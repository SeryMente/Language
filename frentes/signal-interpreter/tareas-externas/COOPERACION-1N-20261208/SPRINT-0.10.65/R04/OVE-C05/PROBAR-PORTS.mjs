import fs from "node:fs";
import path from "node:path";
import {spawn} from "node:child_process";
import {generateKeyPairSync,createHash} from "node:crypto";
const [exe,root]=process.argv.slice(2),fixture=path.join(root,"FIXTURE-EXTENSION"),profile=path.join(root,"PERFIL-CHROMIUM-EFIMERO");
if(fs.existsSync(profile))throw Error("Existing fixture profile");
const mf=path.join(fixture,"manifest.json"),manifest=JSON.parse(fs.readFileSync(mf));
if(!manifest.key){const {publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});manifest.key=publicKey.export({type:"spki",format:"der"}).toString("base64");fs.writeFileSync(mf,JSON.stringify(manifest,null,2))}
const id=createHash("sha256").update(Buffer.from(manifest.key,"base64")).digest("hex").slice(0,32).replace(/./g,c=>"abcdefghijklmnop"[parseInt(c,16)]);
const base="chrome-extension://"+id+"/",viewPrefix=base+"extension/ove-ui/transcript-tab.html#";
const p=spawn(exe,["--headless=new","--disable-gpu","--no-first-run","--no-default-browser-check","--disable-sync","--disable-background-networking","--disable-component-update","--mute-audio","--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost","--disable-extensions-except="+fixture,"--load-extension="+fixture,"--user-data-dir="+profile,"--window-size=1200,800","--remote-debugging-port=0","about:blank"],{stdio:["ignore","ignore","pipe"],windowsHide:true});
let ws,next=0,exit=null,stderr="",results=[],pending=new Map();
p.stderr.on("data",b=>{if(stderr.length<100000)stderr+=b.toString()});p.on("exit",c=>exit=c);p.on("error",e=>{exit=-1;stderr+=String(e)});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,ms=7000){const end=Date.now()+ms;while(Date.now()<end){if(exit!==null)throw Error("browser exited "+exit);const q=await fn();if(q)return q;await delay(80)}throw Error("timeout")}
function send(method,params={},sessionId){return new Promise((resolve,reject)=>{const k=++next;pending.set(k,{resolve,reject});ws.send(JSON.stringify({id:k,method,params,...sessionId&&{sessionId}}));setTimeout(()=>{if(pending.delete(k))reject(Error("CDP timeout "+method))},5000).unref()})}
async function evaluate(s,expression){const r=await send("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true},s);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||"evaluation exception");return r.result?.value}
async function click(s,selector){const q=await evaluate(s,"(()=>{const e=document.querySelector("+JSON.stringify(selector)+");if(!e||e.disabled)throw Error('button unavailable');const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()");await send("Input.dispatchMouseEvent",{type:"mousePressed",x:q.x,y:q.y,button:"left",buttons:1,clickCount:1},s);await send("Input.dispatchMouseEvent",{type:"mouseReleased",x:q.x,y:q.y,button:"left",buttons:0,clickCount:1},s)}
function test(name,pass){results.push({name,pass:!!pass});if(!pass)throw Error(name)}
let status="FAIL",error=null,workerResults=[];
try{
 const port=await until(()=>{const f=path.join(profile,"DevToolsActivePort");return fs.existsSync(f)?Number(fs.readFileSync(f,"utf8").split(/\r?\n/)[0]):0},12000);
 const info=await(await fetch("http://127.0.0.1:"+port+"/json/version")).json();ws=new WebSocket(info.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener("open",r,{once:true});ws.addEventListener("error",j,{once:true})});
 ws.addEventListener("message",e=>{const m=JSON.parse(e.data),q=pending.get(m.id);if(q){pending.delete(m.id);m.error?q.reject(Error(JSON.stringify(m.error))):q.resolve(m.result)}});
 const {targetId:src}=await send("Target.createTarget",{url:base+"test.html"}),{sessionId:s}=await send("Target.attachToTarget",{targetId:src,flatten:true});
 const get=()=>evaluate(s,"window.fixtureState?.()||null");
 const getViews=async()=> (await send("Target.getTargets")).targetInfos.filter(t=>t.type==="page"&&t.url.startsWith(viewPrefix));
 await until(()=>evaluate(s,"window.fixtureReady===true"),10000);
 await evaluate(s,"window.untrusted();true");await delay(120);test("untrusted-gesture-rejected",(await get()).starts===0);
 await send("Target.activateTarget",{targetId:src});await click(s,"#bind");
 let z=await until(async()=>{const q=await get();return q?.stage==="EMBEDDED"&&!q.bridge.busy?q:null},9000);
 test("source-real-port-binding",z.bridge.registered&&z.starts===1&&z.stops===0&&z.rows.join(",")==="FICTICIO_A,FICTICIO_B,FICTICIO_C");
 const obs0=await evaluate(s,"window.fixtureObservation()");test("obs-exact-cached-geometry",obs0.status==="PARTIAL"&&obs0.geometry?.id==="TRANSCRIPT_OVERLAY"&&obs0.geometry.visible===true&&obs0.geometry.scope==="CACHED_OWNER_PLACEMENT_NOT_PAINT"&&obs0.geometry.controlCoverage==="UNKNOWN"&&obs0.media==="UNKNOWN"&&obs0.technical.counts.AVAILABILITY===1);test("obs-no-transcript-or-session-id",!/FICTICIO|fixture-session|fixture-call/.test(JSON.stringify(obs0)));
 const point=await evaluate(s,"window.fixtureHeader()"),initial=z.bridge.geometry;
 await send("Input.dispatchMouseEvent",{type:"mousePressed",x:point.x,y:point.y,button:"left",buttons:1,clickCount:1},s);
 await send("Input.dispatchMouseEvent",{type:"mouseMoved",x:point.x+65,y:point.y+45,button:"left",buttons:1},s);
 await send("Input.dispatchMouseEvent",{type:"mouseReleased",x:point.x+65,y:point.y+45,button:"left",buttons:0,clickCount:1},s);
 const moved=await until(async()=>{const q=await get();return q.bridge.geometry.x!==initial.x&&q.bridge.geometry.y!==initial.y?q.bridge.geometry:null},3000);
 test("trusted-drag-changes-geometry",moved.w===initial.w&&moved.h===initial.h);
 await click(s,"#closeview");z=await until(async()=>{const q=await get();return q.stage==="CLOSED"?q:null},3000);
 test("embedded-close-keeps-session",!z.embedded&&z.starts===1&&z.stops===0);
 await click(s,"#restore");z=await until(async()=>{const q=await get();return q.stage==="EMBEDDED"&&q.embedded?q:null},3000);
 test("explicit-restore-keeps-geometry",JSON.stringify(z.bridge.geometry)===JSON.stringify(moved)&&z.starts===1&&z.stops===0);
 async function openRound(n){
  await send("Target.activateTarget",{targetId:src});await click(s,"#maximize");
  const q=await until(async()=>{const a=await get();return a?.stage==="TAB"&&!a.bridge.busy?a:null},9000);
  test("real-cross-document-commit-"+n,!q.embedded&&q.bridge.remoteCommitted&&q.starts===1&&q.stops===0);
  const o=await evaluate(s,"window.fixtureObservation()");test("obs-no-cross-document-geometry-"+n,o.status==="PARTIAL"&&o.geometry===null&&o.view?.view==="PESTANA"&&o.media==="UNKNOWN");
  const v=await until(async()=>{const a=await getViews();return a.length===1?a[0]:null},5000);
  const {sessionId:t}=await send("Target.attachToTarget",{targetId:v.targetId,flatten:true});
  const vt=()=>evaluate(t,"({ready:window.fixtureTab?.state()?.ready===true,rows:Array.from(document.querySelectorAll('.text')).map(x=>x.textContent),disabled:document.getElementById('minimize').disabled,empty:document.getElementById('transcript').childNodes.length===0,closed:window.fixtureTab?.state()?.closed===true})");
  await until(async()=>{const q=await vt();return q.ready&&!q.disabled},5000);
  const k=await vt();test("actual-tab-semantic-renderer-"+n,k.rows.join(",")==="FICTICIO_A,FICTICIO_B,FICTICIO_C");
  return {v,t,vt}
 }
 for(let n=1;n<=2;n++){
  const {v,t,vt}=await openRound(n);
  if(n===1){
   const fake=await send("Target.createTarget",{url:v.url}),{sessionId:f}=await send("Target.attachToTarget",{targetId:fake.targetId,flatten:true});
   const k=await until(async()=>{const a=await evaluate(f,"window.fixtureTab?.state()||null");return a?.closed===true?a:null},5000);
   test("copied-token-other-document-denied",k.closed&&await evaluate(f,"document.getElementById('transcript').childNodes.length===0&&document.getElementById('minimize').disabled"));
   test("legitimate-view-still-ready",(await vt()).ready);
   await send("Target.closeTarget",{targetId:fake.targetId});
  }
  await send("Target.activateTarget",{targetId:v.targetId});await click(t,"#minimize");
  z=await until(async()=>{const q=await get();return q?.stage==="EMBEDDED"&&!q.bridge.busy&&!q.bridge.remote?q:null},11000);
  test("confirmed-erasure-then-remove-"+n,z.embedded&&z.rows.length===3&&z.starts===1&&z.stops===0&&(await getViews()).length===0);
  test("source-document-preserved-"+n,(await send("Target.getTargets")).targetInfos.some(x=>x.targetId===src));
  test("geometry-preserved-"+n,JSON.stringify(z.bridge.geometry)===JSON.stringify(moved));
 }
 const manual=await openRound(3);await send("Target.closeTarget",{targetId:manual.v.targetId});
 const manualClosed=await until(async()=>{const q=await get();return q.stage==="TAB_REMOVED"&&!q.bridge.remote?q:null},5000);
 test("manual-tab-close-keeps-session",manualClosed.starts===1&&manualClosed.stops===0&&!manualClosed.embedded);
 await send("Target.activateTarget",{targetId:src});await click(s,"#restore");z=await until(async()=>{const q=await get();return q.stage==="EMBEDDED"&&q.embedded?q:null},3000);
 test("manual-close-restore-same-session",z.starts===1&&z.stops===0&&z.rows.length===3&&JSON.stringify(z.bridge.geometry)===JSON.stringify(moved));
 const {v,t,vt}=await openRound(4);
 // Simulate worker termination on the fixture only. No product/other worker.
 const workers=(await send("Target.getTargets")).targetInfos.filter(x=>x.type==="service_worker"&&x.url===base+"worker.mjs");
 test("one-isolated-worker",workers.length===1);
 let termination=null;try{termination=await send("Target.closeTarget",{targetId:workers[0].targetId})}catch(e){termination={error:String(e)}}
 if(termination?.success!==true){try{await send("ServiceWorker.enable",{},s);await send("ServiceWorker.stopAllWorkers",{},s);termination={method:"ServiceWorker.stopAllWorkers"}}catch(e){termination={...termination,stopError:String(e)}}}
 const oldGone=await until(async()=>!(await send("Target.getTargets")).targetInfos.some(x=>x.targetId===workers[0].targetId),7000);
 test("actual-worker-terminated",oldGone);
 const ended=await until(async()=>{const q=await vt();const o=await get();return q.empty&&q.disabled&&["DISCONNECTED","CLEANUP_PENDING"].includes(o?.stage)?{q,o}:null},10000);
 test("disconnect-clears-actual-tab",ended.q.empty&&ended.q.disabled&&ended.o.stops===1);
 test("restart-not-auto-start",ended.o.starts===1&&ended.o.bridge.registered===false);
 test("obs-epoch-revoked-on-disconnect",(await evaluate(s,"window.fixtureObservation()")).status==="UNAVAILABLE");
 const watched=await until(async()=>{const q=await get();return q.stage==="CLEANUP_PENDING"&&q.bridge.cleanupWatch&&q.cleanup?.pending===1?q:null},6000);test("restart-cleanup-read-only",watched.bridge.remote&&watched.stops===1);
 const again=await send("Target.createTarget",{url:v.url}),{sessionId:f}=await send("Target.attachToTarget",{targetId:again.targetId,flatten:true});
 const stale=await until(async()=>{const q=await evaluate(f,"window.fixtureTab?.state()||null");return q?.closed?q:null},6000);
 test("restarted-worker-denies-orphan-token",stale.closed&&await evaluate(f,"document.getElementById('transcript').childNodes.length===0&&document.getElementById('minimize').disabled"));
 test("no-auto-close-or-reauthorize-orphan",(await send("Target.getTargets")).targetInfos.some(x=>x.targetId===v.targetId)&&(await get()).starts===1);
 // Cleanup only in isolated browser fixture; no production tabs.
 await send("Target.closeTarget",{targetId:again.targetId});await delay(120);test("other-tab-removal-not-proof",(await get()).cleanup.pending===1);await send("Target.closeTarget",{targetId:v.targetId});
 const reconciled=await until(async()=>{const q=await get();return q.stage==="CLEANUP_VERIFIED"&&q.cleanup?.pending===0&&!q.bridge.remote?q:null},7000);test("exact-tab-absence-reconciled",reconciled.starts===1&&reconciled.stops===1&&!reconciled.bridge.registered&&!reconciled.embedded);
 workerResults=[{termination,source:await get(),note:"No automatic capture restart. Read-only cleanup channel after actual worker death, negative status retained until exact old tab absence was verified; unrelated removal did not clear pending."}];status="PASS";
}catch(e){error=String(e.stack||e);try{const ts=await send("Target.getTargets");const src=ts.targetInfos.find(x=>x.url===base+"test.html");if(src){const {sessionId}=await send("Target.attachToTarget",{targetId:src.targetId,flatten:true});const s=await evaluate(sessionId,"({state:window.fixtureState?.()||null,closeDebug:window.closeDebug||null})");workerResults=s?.results||[];error+="\nfixture state: "+JSON.stringify(s)}}catch{}}
finally{if(ws){try{await send("Browser.close")}catch{}try{ws.close()}catch{}}if(exit===null)p.kill();fs.writeFileSync(path.join(root,"CHROMIUM-EXTENSION-STDERR.txt"),stderr)}
const report={status,tests:results.length,results,workerResults,error,qualification:"Actual isolated Chromium MV3 two-document ports; exact TRA owner/wire/renderer and OVE adapters; synthetic controller/authority and source route fixture; no real call, provider, MIC or audio. Real service worker termination only if verified."};fs.writeFileSync(path.join(root,"RESULTADO-CHROMIUM-PORTS.json"),JSON.stringify(report,null,2));console.log(JSON.stringify(report));if(status!=="PASS")process.exitCode=1;
