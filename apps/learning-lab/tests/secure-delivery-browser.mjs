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
const profile=await mkdtemp(join(tmpdir(),"abdf-delivery-fixture-"));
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
async function setField(selector,value){
 assert.ok(await evaluate("(()=>{const e=document.querySelector("+JSON.stringify(selector)+");if(!e)return false;Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,"+JSON.stringify(value)+");e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true;})()"));
}
async function createNote(text){
 await until(async()=>await evaluate("Boolean(document.querySelector('#delivery-draft'))"),"authorized composer");
 await setField("#delivery-draft",text);
 await click("Crear enlace de entrega");
 return until(async()=>await evaluate("document.querySelector('#delivery-link')?.value||''"),"issued link");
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
 await navigate(base+"/entrega/crear");
 await until(async()=>await evaluate("document.body.innerText.includes('Acceder como docente')"),"anonymous author denied");
 // Ordinary app authentication against the isolated fixture, never the real account.
 const auth=await evaluate("(async()=>{const h={'Content-Type':'application/json'};const a=await fetch('/api/auth/login',{method:'POST',headers:h,body:JSON.stringify({username:'fixture-owner',password:'synthetic-owner-initial-42'})});if(!a.ok)return a.status;const b=await fetch('/api/auth/change-password',{method:'POST',headers:h,body:JSON.stringify({newPassword:'synthetic-owner-rotated-42'})});return b.status;})()");
 assert.equal(auth,200);
 await navigate(base+"/entrega/crear");
 const discarded=await createNote("Synthetic delivery to revoke");
 assert.ok(discarded.startsWith(base+"/entrega#v2~"));
 await click("Revocar");await click("Confirmar revocación");
 await until(async()=>await evaluate("document.body.innerText.includes('Entrega revocada.')"),"revocation confirmation");
 const text="Welcome to ABDF.\nSynthetic onboarding content — español.";
 const link=await createNote(text);
 assert.ok(link.startsWith(base+"/entrega#v2~"));
 assert.equal(await evaluate("document.querySelector('#delivery-draft')===null"),true);
 await call("Network.clearBrowserCookies");
 await navigate(discarded);
 await click("Open secure delivery");
 await until(async()=>await evaluate("document.body.innerText.includes('unavailable, expired, revoked or already opened')"),"revoked recipient denied");
 await navigate(link);
 await until(async()=>await evaluate("document.body.innerText.includes('Open secure delivery')"),"recipient pre-open");
 assert.equal(await evaluate("Boolean(document.querySelector('pre'))"),false);
 await click("Open secure delivery");
 await until(async()=>await evaluate("document.body.innerText.includes('Delivery opened.')"),"recipient opened");
 assert.equal(await evaluate("document.querySelector('pre')?.textContent"),text);
 assert.equal(await evaluate("location.hash"),"");
 await click("Close delivery");assert.equal(await evaluate("Boolean(document.querySelector('pre'))"),false);
 await navigate(link);
 await click("Open secure delivery");
 await until(async()=>await evaluate("document.body.innerText.includes('unavailable, expired, revoked or already opened')"),"second opening denied");
 console.log("PASS_BROWSER_SECURE_DELIVERY: anonymous author gate; authenticated composition; revoke; anonymous recipient; actual browser decryption; fragment removed; close clears; second opening denied. Isolated synthetic storage only.");
}catch(e){console.error(String(e));process.exitCode=1;}
finally{
 if(ws?.readyState===WebSocket.OPEN){try{await call("Browser.close");}catch{}ws.close();}
 if(browser&&!browser.killed)browser.kill();server.kill();await wait(500);
 await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});
}
