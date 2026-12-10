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
 const sync=()=>evaluate(s,"window.fixtureTick();true");
 const wait=async pred=>until(async()=>{const z=await state();return z&&pred(z)?z:null},6000);
 const hit=async(session,sel)=>{await evaluate(session,"document.querySelector("+JSON.stringify(sel)+").scrollIntoView({block:'center'});true");await click(session,sel)};
 const control=n=>"#earnings .si-r04-transcript-actions button:nth-of-type("+n+")";
 const overlap=(a,b)=>!!a&&!!b&&a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
 await until(()=>evaluate(s,"window.fixtureReady===true"),10000);
 await send("Target.activateTarget",{targetId:src});
 let x=await wait(z=>z.attested&&z.indicator.visible);
 test("attested-observation-no-autostart",x.starts===0&&x.hostBuilds===0&&x.controls===0&&x.indicator.label.includes("degradada"));
 test("indicator-avoids-native-earnings",!overlap(x.indicator.rect,x.native)&&!overlap(x.indicator.rect,x.earnings));
 const bad=await evaluate(s,"window.fixtureHealth('ACTIVE')");
 test("false-active-coverage-fails-closed",bad.indicator.label.includes("no disponible"));
 await evaluate(s,"window.fixtureHealth('DEGRADED')");
 const {targetId:dt}=await send("Target.createTarget",{url:base+"extension/ui/popup.html"}),{sessionId:m}=await send("Target.attachToTarget",{targetId:dt,flatten:true});
 const menu=()=>evaluate(m,"(()=>{const p=document.getElementById('si-ove-transcript-controls');return p?{title:p.querySelector('strong').textContent,detail:p.querySelector('small').textContent,restore:!p.querySelectorAll('button')[0].disabled,close:!p.querySelectorAll('button')[1].disabled}:null})()");
 await until(()=>evaluate(m,"!!document.getElementById('si-ove-transcript-controls')"),8000);
 await send("Target.activateTarget",{targetId:dt});await hit(m,'[data-view="overlays"]');
 let y=await until(async()=>{const q=await menu();return q?.title.includes("no disponible")?q:null},5000);
 test("actual-dashboard-mount-disabled-without-feature",!y.restore&&!y.close);
 await send("Target.activateTarget",{targetId:src});await evaluate(s,"window.fixtureFeature(true)");await wait(z=>z.controls===4&&z.visible);
 await evaluate(s,"document.querySelector("+JSON.stringify(control(1))+").dispatchEvent(new MouseEvent('click',{bubbles:true}));true");await delay(100);
 test("untrusted-gesture-no-host", (await state()).hostBuilds===0&&(await state()).starts===0);
 await hit(s,control(1));x=await wait(z=>z.menu.state==="PREFLIGHT_REQUIRED");
 test("explicit-availability-no-capture",x.checks===1&&x.starts===0&&x.hostBuilds===1);
 await hit(s,control(2));x=await wait(z=>z.bridge.local&&z.view.visible&&z.view.rows.length===3);
 test("one-explicit-synthetic-start-and-real-view",x.starts===1&&x.stops===0&&x.view.rows.join(",")==="FICTICIO_A,FICTICIO_B,FICTICIO_C");
 test("real-view-protects-native-earnings-indicator",!overlap(x.view.rect,x.native)&&!overlap(x.view.rect,x.earnings)&&(!x.indicator.visible||!overlap(x.view.rect,x.indicator.rect)));
 const geometry=x.bridge.geometry;
 x=await evaluate(s,"window.fixturePrivacy(true)");
 test("privacy-suppresses-synchronously",!x.view.visible&&x.view.inert&&!x.indicator.visible&&x.starts===1&&x.stops===0);
 await evaluate(s,"window.fixturePrivacy(false)");x=await wait(z=>z.view.visible&&z.indicator.visible);
 test("privacy-restore-fresh-layout",x.starts===1&&x.stops===0&&x.view.rows.length===3);
 x=await evaluate(s,"window.fixtureFeature(false)");
 test("disabled-feature-hides-view-without-stop",!x.view.visible&&x.view.inert&&x.controls===0&&x.starts===1&&x.stops===0);
 await evaluate(s,"window.fixtureFeature(true)");x=await wait(z=>z.view.visible&&z.controls===4);
 test("feature-reenable-no-new-start",x.starts===1&&x.stops===0&&x.view.rows.length===3);
 await send("Target.activateTarget",{targetId:dt});await hit(m,'[data-view="overlays"]');y=await until(async()=>{const q=await menu();return q?.close?q:null},5000);
 test("actual-dashboard-active-state",y.close&&!y.restore&&!JSON.stringify(y).includes("FICTICIO"));
 await hit(m,"#si-ove-transcript-controls button:nth-of-type(2)");x=await wait(z=>!z.bridge.local&&z.menu.state==="ACTIVE"&&z.menu.view==="CERRADO");
 test("menu-close-preserves-synthetic-session",x.starts===1&&x.stops===0&&!x.view.exists);
 y=await until(async()=>{const q=await menu();return q?.restore?q:null},5000);await hit(m,"#si-ove-transcript-controls button:nth-of-type(1)");
 x=await wait(z=>z.bridge.local&&z.view.visible&&z.visible);
 test("menu-restore-same-geometry-session",x.starts===1&&x.stops===0&&x.view.rows.length===3&&JSON.stringify(x.bridge.geometry)===JSON.stringify(geometry));
 const point=await evaluate(s,"window.fixturePoint()");if(!point)throw Error("maximize button unavailable");
 await send("Input.dispatchMouseEvent",{type:"mousePressed",x:point.x,y:point.y,button:"left",clickCount:1},s);await send("Input.dispatchMouseEvent",{type:"mouseReleased",x:point.x,y:point.y,button:"left",clickCount:1},s);
 x=await wait(z=>z.bridge.remoteCommitted&&!z.bridge.local);
 const vt=await until(async()=>{const a=(await send("Target.getTargets")).targetInfos.filter(t=>t.type==="page"&&t.url.startsWith(viewPrefix));return a.length===1?a[0]:null},5000),{sessionId:v}=await send("Target.attachToTarget",{targetId:vt.targetId,flatten:true});
 const tab=()=>evaluate(v,"({visible:document.visibilityState==='visible',disabled:document.getElementById('minimize').disabled,rows:[...document.querySelectorAll('.text')].map(x=>x.textContent)})");
 const t=await until(async()=>{const q=await tab();return q.visible&&!q.disabled&&q.rows.length===3?q:null},5000);
 test("actual-production-tab-entry-authenticated",t.rows.join(",")==="FICTICIO_A,FICTICIO_B,FICTICIO_C"&&x.starts===1&&x.stops===0);
 await hit(v,"#minimize");x=await wait(z=>z.bridge.local&&!z.bridge.remote&&z.visible&&z.view.visible);
 test("actual-tab-minimize-erasure-and-close",x.starts===1&&x.stops===0&&x.cleanup.pending===0&&!(await send("Target.getTargets")).targetInfos.some(t=>t.targetId===vt.targetId));
 await hit(s,control(4));x=await wait(z=>z.stops===1&&!z.view.exists&&!z.bridge.local);
 test("explicit-stop-purges-local",x.starts===1&&x.stops===1&&x.cleanup.pending===0);
 await evaluate(s,"window.fixtureNewCall()");x=await wait(z=>z.attested&&z.attests===2&&z.controls===4&&!z.bridge.registered);
 test("next-call-retired-binding-no-automatic-start",x.hostBuilds===1&&x.starts===1&&x.stops===1);
 await hit(s,control(1));x=await wait(z=>z.menu.state==="PREFLIGHT_REQUIRED"&&z.checks===2);await hit(s,control(2));x=await wait(z=>z.starts===2&&z.bridge.local&&z.view.visible);
 test("explicit-second-call-reuses-host-not-binding",x.hostBuilds===1&&x.starts===2&&x.stops===1&&x.view.rows.length===3);
 await hit(s,control(4));x=await wait(z=>z.stops===2&&!z.view.exists);
 x=await evaluate(s,"window.fixtureEnd()");test("end-retires-geometry-and-indicator",!x.attested&&!x.indicator.exists&&!x.view.exists&&x.controls===0);
 workerResults=[{actualClassicWorker:true,actualDashboardNavigation:true,actualTabEntry:true,syntheticController:true,starts:x.starts,stops:x.stops,hostBuilds:x.hostBuilds,attests:x.attests}];status="PASS";
}catch(e){error=String(e.stack||e);try{const ts=await send("Target.getTargets");const src=ts.targetInfos.find(x=>x.url===base+"test.html");if(src){const {sessionId}=await send("Target.attachToTarget",{targetId:src.targetId,flatten:true});const s=await evaluate(sessionId,"({state:window.fixtureState?.()||null,closeDebug:window.closeDebug||null})");workerResults=s?.results||[];error+="\nfixture state: "+JSON.stringify(s)}}catch{}}
finally{if(ws){try{await send("Browser.close")}catch{}try{ws.close()}catch{}}if(exit===null)p.kill();fs.writeFileSync(path.join(root,"CHROMIUM-EXTENSION-STDERR.txt"),stderr)}
const report={status,tests:results.length,results,workerResults,error,qualification:"Actual isolated Chromium classic worker, exact C09 document presentation/OVE dashboard/TRA owner-wire-renderer and production tab entry; synthetic call, authority, controller and OBS health, no live portal, media or capture."};fs.writeFileSync(path.join(root,"RESULTADO-CHROMIUM-C09.json"),JSON.stringify(report,null,2));console.log(JSON.stringify(report));if(status!=="PASS")process.exitCode=1;
