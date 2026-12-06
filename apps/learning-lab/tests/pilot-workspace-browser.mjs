// Isolated, real Chromium UI acceptance. Uses only a temporary profile and synthetic provider.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createServer} from "node:net";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(fn,label)=>{for(let i=0;i<100;i++){try{const v=await fn();if(v)return v;}catch{}await wait(150);}throw Error("Timeout: "+label);};
const port=await new Promise((resolve,reject)=>{const s=createServer();s.once("error",reject);s.listen(0,"127.0.0.1",()=>{const p=s.address().port;s.close(()=>resolve(p));});});
const base="http://127.0.0.1:"+port;
const profile=await mkdtemp(join(tmpdir(),"abdf-workspace-fixture-"));
const next=fileURLToPath(new URL("../node_modules/next/dist/bin/next",import.meta.url));
const preload=new URL("./fixtures/http-mock-drive.mjs",import.meta.url).href;
const server=spawn(process.execPath,["--import",preload,next,"start","--hostname","127.0.0.1","--port",String(port)],{stdio:"ignore",env:{...process.env,NEXT_TELEMETRY_DISABLED:"1"},windowsHide:true});
let browser,ws,seq=0;
const pending=new Map();
async function call(method,params={}){
 if(ws.readyState!==WebSocket.OPEN)throw Error("Browser connection closed.");
 const id=++seq;
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{pending.delete(id);reject(Error("Browser command timeout: "+method));},12000);
  pending.set(id,{resolve:v=>{clearTimeout(timer);resolve(v);},reject:e=>{clearTimeout(timer);reject(e);}});
  ws.send(JSON.stringify({id,method,params}));
 });
}
async function evaluate(expression){
 const res=await call("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true,userGesture:true});
 if(res.exceptionDetails)throw Error("Browser evaluation failed.");
 return res.result.value;
}
async function navigate(url){await call("Page.navigate",{url});await until(async()=>await evaluate("document.readyState === 'complete'"),"page load");}
async function click(text){
 await until(async()=>await evaluate("Array.from(document.querySelectorAll('button')).some(b=>!b.disabled&&b.textContent.trim()==="+JSON.stringify(text)+")"),"enabled "+text);
 assert.ok(await evaluate("(()=>{const b=Array.from(document.querySelectorAll('button')).find(b=>!b.disabled&&b.textContent.trim()==="+JSON.stringify(text)+");if(!b)return false;b.click();return true;})()"));
}
try{
 await until(async()=>(await fetch(base)).ok,"synthetic Next server");
 const executable=process.env.ABDF_TEST_CHROME||(process.platform==="win32"?"C:/Program Files/Google/Chrome/Application/chrome.exe":"google-chrome");
 const args=["--headless=new","--no-first-run","--no-default-browser-check","--disable-background-networking","--disable-sync","--disable-extensions","--disable-component-update","--disable-dev-shm-usage","--remote-debugging-port=0","--remote-debugging-address=127.0.0.1","--user-data-dir="+profile,"about:blank"];
 if(process.getuid?.()===0)args.unshift("--no-sandbox");
 browser=spawn(executable,args,{stdio:"ignore",windowsHide:true});browser.on("error",()=>{});
 const devtools=await until(async()=>(await readFile(join(profile,"DevToolsActivePort"),"utf8")).split(/\r?\n/)[0],"isolated Chromium");
 const pages=await (await fetch("http://127.0.0.1:"+devtools+"/json/list")).json();
 const page=pages.find(p=>p.type==="page");assert.ok(page);
 ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener("open",resolve,{once:true});ws.addEventListener("error",reject,{once:true});});
 ws.addEventListener("message",e=>{const v=JSON.parse(e.data);if(!v.id)return;const p=pending.get(v.id);if(p){pending.delete(v.id);v.error?p.reject(Error(v.error.message)):p.resolve(v.result);}});
 await call("Page.enable");await call("Runtime.enable");await call("Network.enable");

 // Compiled local fixture routes only; no real learner, microphone or remote provider.
 const viewport=async(width,height)=>{await call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});await wait(150);};
 const fit=async label=>{const box=await evaluate("({client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth})");assert.ok(box.scroll<=box.client+1,label+" horizontal overflow: "+JSON.stringify(box));};
 const authAs=async(role)=>evaluate("(async()=>{const student="+JSON.stringify(role==="student")+";const h={'Content-Type':'application/json'};const a=await fetch(student?'/api/practice/auth':'/api/auth/login',{method:'POST',headers:h,body:JSON.stringify({username:student?'fixture-student':'fixture-owner',password:student?'synthetic-student-initial-42':'synthetic-owner-initial-42'})});if(!a.ok)return a.status;return (await fetch(student?'/api/practice/auth/change':'/api/auth/change-password',{method:'POST',headers:h,body:JSON.stringify({newPassword:student?'synthetic-student-rotated-42':'synthetic-owner-rotated-42'})})).status;})()");
 if(process.env.ABDF_TEST_PEDAGOGY_PAUSED==="1"){
  await viewport(390,844);await navigate(base+"/practica");
  await until(async()=>await evaluate("Boolean(document.querySelector('#username'))"),"paused student sign-in");
  assert.equal(await authAs("student"),200);
  await navigate(base+"/practica");
  await until(async()=>await evaluate("document.body.innerText.includes('El registro está temporalmente pausado')&&document.body.innerText.includes('Los envíos están temporalmente pausados')"),"student read-only readiness");
  await evaluate("Array.from(document.querySelectorAll('summary')).find(e=>e.textContent.includes('Sugerir o modificar objetivos')).click()");
  assert.equal(await evaluate("document.querySelector('#goal-0-original')?.disabled"),true);
  assert.equal(await evaluate("document.querySelector('#exchange-word')?.disabled"),true);
  await evaluate("Array.from(document.querySelectorAll('summary')).find(e=>e.textContent.includes('Conversación privada')).click()");
  assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Enviar al docente')?.disabled"),true);
  assert.deepEqual(await evaluate("(async()=>{const goals=await (await fetch('/api/goals',{cache:'no-store'})).json(),exchange=await (await fetch('/api/practice/exchange',{cache:'no-store'})).json();const write=await fetch('/api/practice/exchange',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'message',requestId:crypto.randomUUID(),text:'Synthetic blocked write',share:true})});return [goals.writeMode,exchange.writeMode,goals.state.current,exchange.items.length,write.status]})()"),["anchor-required","anchor-required",null,0,409]);
  await fit("paused student mobile");
  await call("Network.clearBrowserCookies");await viewport(1440,900);await navigate(base+"/expediente");assert.equal(await authAs("owner"),200);
  await navigate(base+"/expediente");await until(async()=>await evaluate("document.body.innerText.includes('El registro está temporalmente pausado')&&document.body.innerText.includes('Los envíos están temporalmente pausados')"),"teacher read-only readiness");
  await evaluate("Array.from(document.querySelectorAll('summary')).find(e=>e.textContent.includes('Registrar propuesta docente')).click()");
  assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Preparar marco inicial de español oral')?.disabled"),true);
  assert.equal(await evaluate("document.querySelector('#exchange-observation')?.disabled"),true);
  assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Actualizar objetivos'))?.disabled"),false);
  await fit("paused teacher desktop");
  console.log("PASS_BROWSER_PEDAGOGY_PAUSED: actual compiled routes and no anchor; readable history, disabled writes, update remains available, direct write rejected.");
 }else{
 await viewport(390,844);await navigate(base+"/practica");
 await until(async()=>await evaluate("Boolean(document.querySelector('#username'))"),"student sign-in");
 await fit("student sign-in mobile");assert.equal(await authAs("student"),200);
 await navigate(base+"/practica");await until(async()=>await evaluate("Boolean(document.querySelector('#goals-heading')&&document.querySelector('#report-heading'))"),"student workspace");
 await until(async()=>await evaluate("document.body.innerText.includes('Sin objetivo acordado publicado')"),"empty student goals");
 assert.equal(await evaluate("document.querySelector('.pilot-workspace-title')?.textContent"),"Tu laboratorio personal");
 assert.equal(await evaluate("document.querySelectorAll('main h1').length"),1);
 assert.equal(await evaluate("Array.from(document.querySelectorAll('.pilot-section-nav a')).every(a=>Boolean(document.querySelector(a.hash)))"),true);
 assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Grabar mi relato'))?.disabled"),true);
 assert.equal(await evaluate("document.querySelector('#goals-heading').compareDocumentPosition(document.querySelector('#practice-evidence'))&Node.DOCUMENT_POSITION_FOLLOWING"),4);
 await fit("student workspace mobile");
 await evaluate("Array.from(document.querySelectorAll('summary')).find(e=>e.textContent.includes('Sugerir o modificar objetivos')).click()");
 await until(async()=>await evaluate("Boolean(document.querySelector('#goal-0-original'))"),"goal editor");
 assert.equal(await evaluate("Boolean(document.querySelector('label[for=goal-0-original]'))"),true);
 await fit("student goal editor mobile");
 await viewport(1440,900);await fit("student desktop");
 await call("Network.clearBrowserCookies");await navigate(base+"/expediente");assert.equal(await authAs("owner"),200);
 await navigate(base+"/expediente");await until(async()=>await evaluate("Boolean(document.querySelector('#d02-heading'))"),"owner workspace");
 await until(async()=>await evaluate("document.body.innerText.includes('Sin objetivo acordado publicado')"),"owner goal state");
 assert.equal(await evaluate("document.querySelectorAll('main h1').length"),1);
 await evaluate("Array.from(document.querySelectorAll('summary')).find(e=>e.textContent.includes('Registrar propuesta docente')).click()");
 await click("Preparar marco inicial de español oral");
 assert.equal(await evaluate("document.querySelectorAll('[id^=goal-][id$=-original]').length"),5);
 assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Registrar propuesta')?.disabled"),true);
 await viewport(390,844);await fit("five-dimension owner form mobile");await viewport(1440,900);
 const proposal=await evaluate("(async()=>{const h={'Content-Type':'application/json'},body={kind:'proposal',requestId:crypto.randomUUID(),baseId:null,derivedFrom:null,workflow:'reviewed-v1',confirm:true,content:{targetLanguage:'Español',supportLanguage:'Inglés',objectives:[{original:'Synthetic narrative objective',task:'Comparable oral task',behavior:'Observable relation',context:'Synthetic independent narration',evidence:'Reviewed audio',comparison:'Same task and assistance',criterion:'Recognize a causal relation',provenance:{dimension:'narrative',sourceKind:'teacher-documented',reference:'Synthetic documented source',date:null,priority:'primary'}}]}};const p=await fetch('/api/goals',{method:'POST',headers:h,body:JSON.stringify(body)});if(!p.ok)return {status:p.status};const d=await p.json();const r=await fetch('/api/goals',{method:'POST',headers:h,body:JSON.stringify({kind:'review',requestId:crypto.randomUUID(),proposalId:d.event.id,note:'Synthetic reviewed provenance',confirm:true})});return {status:r.status};})()");
 assert.equal(proposal.status,200);
 await navigate(base+"/expediente");await until(async()=>await evaluate("document.body.innerText.includes('Revisada · en deliberación')"),"reviewed provenance rendered");
 assert.ok(await evaluate("document.body.innerText.includes('Synthetic documented source')"));await fit("teacher desktop");
 await click("Ver como estudiante");await click("Consultar vista");
 await until(async()=>await evaluate("document.body.innerText.includes('Solo consulta · Comprobante')&&Boolean(document.querySelector('#goals-heading'))"),"read-only student preview");
 assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Grabar mi relato'))?.disabled"),true);
 assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Registrar mi acuerdo')?.disabled"),true);
 assert.equal(await evaluate("Array.from(document.querySelectorAll('.pilot-panel input[type=file]')).every(e=>e.disabled)"),true);
 await viewport(390,844);await fit("read-only preview mobile");
 await click("Volver al expediente");await until(async()=>await evaluate("Boolean(document.querySelector('.pilot-section-nav'))"),"return to teacher");
 console.log("PASS_BROWSER_WORKSPACE: 390x844 and 1440x900, section navigation, headings, draft framework, provenance/review, consent disabled and read-only preview. Synthetic only.");
 }
}catch(e){console.error(String(e));process.exitCode=1;}
finally{
 if(ws?.readyState===WebSocket.OPEN){try{await call("Browser.close");}catch{}ws.close();}
 if(browser&&!browser.killed)browser.kill();server.kill();await wait(500);
 await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});
}
