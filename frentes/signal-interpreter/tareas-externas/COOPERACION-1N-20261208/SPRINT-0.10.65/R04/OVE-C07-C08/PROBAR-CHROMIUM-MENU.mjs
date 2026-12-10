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
 const state=()=>evaluate(s,"window.fixtureState?.()||null");
 await until(()=>evaluate(s,"window.fixtureReady===true"),10000);
 await send("Target.activateTarget",{targetId:src});await click(s,"#bind");
 let x=await until(async()=>{const q=await state();return q?.menu.ready&&q.stage==="EMBEDDED"?q:null},8000);
 const geometry=x.bridge.geometry;
 test("real-source-session-and-menu-port",x.starts===1&&x.stops===0&&x.rows.join(",")==="FICTICIO_A,FICTICIO_B,FICTICIO_C");
 const {targetId:dt}=await send("Target.createTarget",{url:base+"extension/ui/popup.html"}),{sessionId:m}=await send("Target.attachToTarget",{targetId:dt,flatten:true});
 const menu=()=>evaluate(m,"window.fixtureDashboard?.()||null");
 await until(()=>evaluate(m,"window.fixtureReady===true"),6000);
 await send("Target.activateTarget",{targetId:dt});await click(m,"#refresh");
 let y=await until(async()=>{const q=await menu();return q?.close?q:null},5000);
 test("real-dashboard-authenticated-state",y.close&&!y.restore&&!JSON.stringify(y).includes("FICTICIO"));
 test("source-hidden-when-menu-active",!(await state()).visible&&y.visible);
 await evaluate(m,"document.querySelectorAll('#si-ove-transcript-controls button')[1].dispatchEvent(new MouseEvent('click',{bubbles:true}));true");await delay(100);
 test("synthetic-event-no-close",(await state()).stage==="EMBEDDED");
 await click(m,"#si-ove-transcript-controls button:nth-of-type(2)");
 x=await until(async()=>{const q=await state();return q.stage==="CLOSED"&&!q.bridge.local?q:null},6000);
 test("actual-menu-close-keeps-session",x.starts===1&&x.stops===0&&x.rows.length===0&&x.cleanup.pending===0);
 y=await until(async()=>{const q=await menu();return q?.restore?q:null},5000);
 test("menu-restoration-permitted",y.restore&&!y.close);
 await click(m,"#si-ove-transcript-controls button:nth-of-type(1)");
 x=await until(async()=>{const q=await state();return q.stage==="EMBEDDED"&&q.visible&&q.bridge.local?q:null},6000);
 test("actual-restore-focuses-only-source",x.starts===1&&x.stops===0&&x.rows.length===3&&x.visible);
 test("geometry-preserved-after-menu-restore",JSON.stringify(x.bridge.geometry)===JSON.stringify(geometry));
 test("dashboard-retained-no-new-view-tab",(await send("Target.getTargets")).targetInfos.some(t=>t.targetId===dt)&&!(await send("Target.getTargets")).targetInfos.some(t=>t.url.startsWith(viewPrefix)));
 await send("Target.activateTarget",{targetId:src});await click(s,"#maximize");
 x=await until(async()=>{const q=await state();return q.stage==="TAB"&&q.bridge.remoteCommitted?q:null},6000);
 const vt=await until(async()=>{const a=(await send("Target.getTargets")).targetInfos.filter(t=>t.url.startsWith(viewPrefix)&&t.type==="page");return a.length===1?a[0]:null},5000);
 const {sessionId:v}=await send("Target.attachToTarget",{targetId:vt.targetId,flatten:true});
 const viewState=()=>evaluate(v,"({ready:window.fixtureTab?.state()?.ready===true,visible:document.visibilityState==='visible',disabled:document.getElementById('minimize').disabled,rows:[...document.querySelectorAll('.text')].map(x=>x.textContent),status:document.getElementById('status').textContent})");
 await until(async()=>{const a=await viewState();return a.ready&&!a.disabled&&a.visible},5000);
 test("maximized-tab-actual-source-hidden",!x.visible&&x.starts===1&&x.stops===0&&(await viewState()).rows.length===3);
 await evaluate(s,"window.fixturePlacementDenied(true);true");await click(v,"#minimize");
 x=await until(async()=>{const q=await state();return q.stage==="TAB_RETAINED"&&!q.bridge.busy?q:null},6000);
 const retained=await until(async()=>{const q=await viewState();return q.visible&&!q.disabled?q:null},5000);
 x=await state();test("minimize-no-geometry-retains-view-and-text",x.starts===1&&x.stops===0&&x.bridge.remoteCommitted&&retained.rows.length===3&&!x.visible);
 await evaluate(s,"window.fixturePlacementDenied(false);true");await click(v,"#minimize");
 x=await until(async()=>{const q=await state();return q.stage==="EMBEDDED"&&q.visible&&q.bridge.local&&!q.bridge.remote?q:null},8000);
 test("actual-minimize-waits-fresh-placement",x.starts===1&&x.stops===0&&x.rows.length===3&&JSON.stringify(x.bridge.geometry)===JSON.stringify(geometry));
 test("minimize-erasure-and-owned-tab-removed",x.cleanup.pending===0&&!(await send("Target.getTargets")).targetInfos.some(t=>t.targetId===vt.targetId));
 await send("Target.activateTarget",{targetId:dt});await click(m,"#refresh");await until(async()=>{const q=await menu();return q?.close},5000);
 await click(m,"#si-ove-transcript-controls button:nth-of-type(2)");await until(async()=>{const q=await state();return q.stage==="CLOSED"},5000);
 await until(async()=>{const q=await menu();return q?.restore},5000);
 await evaluate(s,"window.fixtureRetire();true");await click(m,"#si-ove-transcript-controls button:nth-of-type(1)");await delay(2400);
 x=await state();y=await menu();
 test("stale-epoch-no-focus-no-restore",x.stage==="CLOSED"&&!x.visible&&y.visible&&x.starts===1&&x.stops===0);
 const {targetId:foreign}=await send("Target.createTarget",{url:base+"extension/ui/popup.html?foreign=1"}),{sessionId:f}=await send("Target.attachToTarget",{targetId:foreign,flatten:true});
 await until(()=>evaluate(f,"window.fixtureReady===true"),5000);await send("Target.activateTarget",{targetId:foreign});await click(f,"#refresh");await delay(600);
 const bad=await evaluate(f,"window.fixtureDashboard()");test("wrong-dashboard-url-no-authority",!bad.restore&&!bad.close&&bad.title.includes("no acreditada"));
 await send("Target.closeTarget",{targetId:foreign});
 await send("Target.closeTarget",{targetId:src});await send("Target.activateTarget",{targetId:dt});await click(m,"#refresh");await delay(400);
 y=await menu();test("removed-source-no-menu-authority",!y.close&&!y.restore);
 workerResults=[{sourceRemoved:true,syntheticController:true,actualPorts:true,actualVisibility:true}];status="PASS";
}catch(e){error=String(e.stack||e);try{const ts=await send("Target.getTargets");const src=ts.targetInfos.find(x=>x.url===base+"test.html");if(src){const {sessionId}=await send("Target.attachToTarget",{targetId:src.targetId,flatten:true});const s=await evaluate(sessionId,"({state:window.fixtureState?.()||null,closeDebug:window.closeDebug||null})");workerResults=s?.results||[];error+="\nfixture state: "+JSON.stringify(s)}}catch{}}
finally{if(ws){try{await send("Browser.close")}catch{}try{ws.close()}catch{}}if(exit===null)p.kill();fs.writeFileSync(path.join(root,"CHROMIUM-EXTENSION-STDERR.txt"),stderr)}
const report={status,tests:results.length,results,workerResults,error,qualification:"Actual isolated Chromium MV3 menu and source documents, real ports/visibility, exact OVE/TRA owner/wire/renderer and OBS modules, synthetic controller and authority, no provider/media/capture"};fs.writeFileSync(path.join(root,"RESULTADO-CHROMIUM-MENU-Y-MINIMIZACION.json"),JSON.stringify(report,null,2));console.log(JSON.stringify(report));if(status!=="PASS")process.exitCode=1;
