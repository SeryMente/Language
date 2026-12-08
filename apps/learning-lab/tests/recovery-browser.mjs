// Isolated recovery UI acceptance with real PostgreSQL and synthetic mailbox.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createServer} from "node:net";
import {mkdir,mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {initializeFixture} from "./fixtures/auth-db-fixture.mjs";
const db=await initializeFixture();
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(fn,label)=>{for(let i=0;i<100;i++){try{const v=await fn();if(v)return v;}catch{}await wait(150);}throw Error("Timeout: "+label);};
const port=await new Promise((resolve,reject)=>{const s=createServer();s.once("error",reject);s.listen(0,"127.0.0.1",()=>{const p=s.address().port;s.close(()=>resolve(p));});});
const base="http://127.0.0.1:"+port;
const profile=await mkdtemp(join(tmpdir(),"abdf-recovery-browser-fixture-")),mailbox=join(profile,"mail.jsonl");
const next=fileURLToPath(new URL("../node_modules/next/dist/bin/next",import.meta.url));
const preload=new URL("./fixtures/http-mock-drive.mjs",import.meta.url).href;
const server=spawn(process.execPath,["--import",preload,next,"start","--hostname","127.0.0.1","--port",String(port)],{stdio:"ignore",env:{...process.env,NEXT_TELEMETRY_DISABLED:"1",ABDF_RECOVERY_TEST_MAILBOX:mailbox,ABDF_PROFILE_ENABLED:"1"},windowsHide:true});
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
async function setField(selector,value){
 assert.ok(await evaluate("(()=>{const e=document.querySelector("+JSON.stringify(selector)+");if(!e)return false;Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,"+JSON.stringify(value)+");e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true;})()"));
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

 // Only fixture requests receive a simulated trusted edge header/origin; browser still exercises compiled real routes.
 ws.addEventListener("message",async e=>{
  const v=JSON.parse(e.data);if(v.method!=="Fetch.requestPaused")return;
  const p=v.params,headers=Object.entries(p.request.headers).filter(([k])=>!["origin","x-vercel-forwarded-for"].includes(k.toLowerCase())).map(([name,value])=>({name,value:String(value)}));
  if(p.request.method==="POST")headers.push({name:"Origin",value:["/api/practice/auth","/api/auth/login"].includes(new URL(p.request.url).pathname)?base:"https://abdf-recovery-fixture.test"},{name:"x-vercel-forwarded-for",value:"192.0.2.77"});
  await call("Fetch.continueRequest",{requestId:p.requestId,headers}).catch(()=>{});
 });
 await call("Fetch.enable",{patterns:[{urlPattern:base+"/api/auth/recovery/*"},{urlPattern:base+"/api/auth/profile"},{urlPattern:base+"/api/practice/auth"},{urlPattern:base+"/api/auth/login"}]});
 await call("Emulation.setDeviceMetricsOverride",{width:1280,height:900,deviceScaleFactor:1,mobile:false});
 const artifacts=join(process.cwd(),"tests",".artifacts","recovery");
 await mkdir(artifacts,{recursive:true});
 async function capture(name){
  const v=await call("Page.captureScreenshot",{format:"png",fromSurface:true});
  await writeFile(join(artifacts,name+".png"),Buffer.from(v.data,"base64"));
 }
 await navigate(base+"/recuperar?role=student");
 await until(async()=>await evaluate("Boolean(document.querySelector('#recovery-identifier'))"),"student recovery form enabled");
 assert.equal(await evaluate("document.querySelector('main').lang"),"en");
 assert.equal(await evaluate("document.querySelector('.recovery-primary').disabled"),true);
 assert.equal(await evaluate("document.documentElement.scrollWidth<=innerWidth"),true);
 await capture("01-student-recovery");
 await setField("#recovery-identifier","fixture-student");
 await click("Send secure link");
 await until(async()=>await evaluate("document.querySelector('h1')?.textContent==='Check your inbox'"),"generic confirmation");
 await capture("02-confirmation");
 const mail=await until(async()=>{const raw=await readFile(mailbox,"utf8");return JSON.parse(raw.trim().split("\n")[0]).mime;},"synthetic mail");
 assert.ok(mail.includes("To: student@example.test\r\n")&&mail.includes("Content-Type: text/html"));
 const part=mail.match(/Content-Type: text\/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n([\s\S]+?)\r\n--abdf-recovery-/)?.[1];assert.ok(part);
 const message=Buffer.from(part.replace(/\s/g,""),"base64").toString("utf8");
 const token=message.match(/\/restablecer\?lang=en&role=student#([A-Za-z0-9_-]{43})/)?.[1];assert.ok(token);
 await navigate(base+"/restablecer?lang=en&role=student#"+token);
 await until(async()=>await evaluate("document.body.innerText.includes('Recovery link received')"),"linked reset form");
 assert.equal(await evaluate("location.hash===''&&location.search===''&&document.querySelector('#recovery-code')===null"),true);
 assert.equal(await evaluate("document.querySelector('.recovery-primary').disabled"),true);
 assert.equal(await evaluate("document.querySelector('#recovery-password').type"),"password");
 await capture("03-new-password");
 const dimensions=await evaluate("({viewportHeight:innerHeight,documentHeight:document.documentElement.scrollHeight,cardHeight:Math.round(document.querySelector('.recovery-card').getBoundingClientRect().height),footerBottom:Math.round(document.querySelector('.recovery-footer').getBoundingClientRect().bottom)})");
 console.log(JSON.stringify({recoveryLayout:dimensions}));
 assert.equal(await evaluate("document.documentElement.scrollHeight<=innerHeight+2"),true,"reset form, primary action and footer should fit desktop viewport");
 await setField("#recovery-password","new8Stu1");
 await evaluate("document.querySelector('.recovery-eye').click()");
 assert.equal(await evaluate("document.querySelector('#recovery-password').type"),"text");
 await evaluate("document.querySelector('.recovery-eye').click()");
 await setField("#recovery-confirm","mismatch-1");
 assert.equal(await evaluate("document.querySelector('.recovery-primary').disabled"),true);
 await setField("#recovery-confirm","new8Stu1");
 await click("Reset password");
 await until(async()=>await evaluate("document.querySelector('h1')?.textContent==='Password updated'"),"successful password change");
 assert.equal(await evaluate("document.querySelector('.recovery-primary').getAttribute('href')"),"/practica");
 assert.equal(await evaluate("document.querySelector('#recovery-password')===null"),true);
 await capture("04-success");
 await navigate(base+"/recuperar?role=owner");
 await until(async()=>await evaluate("Boolean(document.querySelector('#recovery-identifier'))"),"teacher recovery form");
 assert.equal(await evaluate("document.querySelector('main').lang"),"es");
 await capture("05-teacher-recovery");

 await navigate(base+"/practica");
 await until(async()=>await evaluate("Boolean(document.querySelector('#username'))"),"student sign-in after recovery");
 await setField("#username","fixture-student");await setField("#password","new8Stu1");await click("Entrar");
 await until(async()=>await evaluate("Boolean(document.querySelector('#pilot-profile'))"),"student profile surface");assert.equal(await evaluate("document.querySelector('#profile-name')===null"),true,"closed profile does not eagerly read private fields");
 await evaluate("document.querySelector('#pilot-profile summary').click()");
 await until(async()=>await evaluate("Boolean(document.querySelector('#profile-name'))"),"student profile available");
 await setField("#profile-name","Synthetic Learner");await setField("#profile-phone","+52 442 123 4567");
 await evaluate("(async()=>{const c=document.createElement('canvas');c.width=320;c.height=160;const x=c.getContext('2d');x.fillStyle='#142B45';x.fillRect(0,0,c.width,c.height);const b=await new Promise(r=>c.toBlob(r,'image/png'));const d=new DataTransfer();d.items.add(new File([b],'fixture.png',{type:'image/png'}));const f=document.querySelector('#profile-photo');f.files=d.files;f.dispatchEvent(new Event('change',{bubbles:true}));return true;})()");
 await until(async()=>await evaluate("document.querySelector('#pilot-profile').innerText.includes('Fotograf\u00eda seleccionada')"),"photo selected");
 await click("Guardar perfil");
 await until(async()=>await evaluate("document.querySelector('#pilot-profile').innerText.includes('Perfil guardado y recuperado.')&&Boolean(document.querySelector('#pilot-profile img[src^=\"data:image/jpeg;base64,\"]'))"),"persisted profile with verified photograph");
 await evaluate("document.querySelector('#pilot-profile').scrollIntoView({block:'center'})");await capture("06-private-profile");
 await navigate(base+"/practica");await until(async()=>await evaluate("Boolean(document.querySelector('#pilot-profile'))"),"profile after reload");await evaluate("document.querySelector('#pilot-profile summary').click()");
 await until(async()=>await evaluate("document.querySelector('#profile-name')?.value==='Synthetic Learner'&&document.querySelector('#profile-phone')?.value==='+52 442 123 4567'&&Boolean(document.querySelector('#pilot-profile img'))"),"recovered name phone and photograph");
 assert.equal(await evaluate("document.documentElement.scrollWidth<=innerWidth"),true);
 await setField("#profile-phone","");await click("Quitar fotograf\u00eda");await click("Guardar perfil");
 await until(async()=>await evaluate("document.querySelector('#pilot-profile').innerText.includes('Perfil guardado y recuperado.')&&document.querySelector('#pilot-profile img')===null"),"photo removal saved");
 await click("Salir");
 await until(async()=>await evaluate("document.querySelector('#pilot-profile')===null"),"logout clears private profile");

 await navigate(base+"/expediente");await until(async()=>await evaluate("Boolean(document.querySelector('#username'))"),"teacher sign-in");
 await setField("#username","fixture-owner");await setField("#password","synthetic-owner-initial-42");await click("Entrar");
 await until(async()=>await evaluate("Boolean(document.querySelector('#new-password'))"),"teacher first-access rotation");
 await setField("#new-password","own8Test");await setField("#confirm","own8Test");await click("Guardar y continuar");
 await until(async()=>await evaluate("Boolean(document.querySelector('#pilot-profile'))"),"teacher profile surface");
 await evaluate("document.querySelector('#pilot-profile summary').click()");
 await until(async()=>await evaluate("document.querySelector('#profile-name')?.value===''&&document.querySelector('#profile-phone')?.value===''&&document.querySelector('#pilot-profile img')===null"),"teacher does not inherit learner profile");
 await setField("#profile-name","Synthetic Teacher");await setField("#profile-phone","555 000 0001");await click("Guardar perfil");
 await until(async()=>await evaluate("document.querySelector('#pilot-profile').innerText.includes('Perfil guardado y recuperado.')&&document.querySelector('#profile-name').value==='Synthetic Teacher'"),"teacher profile saved");
 await evaluate("document.querySelector('#pilot-profile').scrollIntoView({block:'center'})");await capture("07-teacher-profile");
 await click("Salir");await until(async()=>await evaluate("document.querySelector('#pilot-profile')===null"),"teacher logout clears private profile");

 console.log("PASS_BROWSER_PRIVATE_PROFILE: both actual role forms, Unicode labels, synthetic image, exact persisted display and removal; logout clears private views.");

 console.log(JSON.stringify({status:"PASS_RECOVERY_DESKTOP_BROWSER",checks:10,screenshots:7,scope:"isolated Chromium, real fixture PostgreSQL, synthetic mail; no live data"}));
}finally{
 try{ws?.close();}catch{}
 browser?.kill();server.kill();
 await new Promise(resolve=>{if(server.exitCode!==null)resolve();else server.once("exit",resolve)});
 await db.end();await rm(profile,{recursive:true,force:true}).catch(()=>{});
}
