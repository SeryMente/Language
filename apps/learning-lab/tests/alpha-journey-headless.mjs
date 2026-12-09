import {readFileSync,writeFileSync,existsSync,mkdirSync} from "node:fs";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const dir=process.argv[2],chrome=process.argv[3],profile=join(dir,"isolated-cdp-r02");
mkdirSync(profile,{recursive:true});
const proc=spawn(chrome,["--headless=new","--disable-gpu","--disable-extensions","--disable-background-networking","--no-first-run","--no-default-browser-check","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{stdio:"ignore"});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let socket;
try{
 const marker=join(profile,"DevToolsActivePort");
 for(let i=0;i<80&&!existsSync(marker);i++)await sleep(100);
 assert.ok(existsSync(marker),"headless CDP port unavailable");
 const port=readFileSync(marker,"utf8").split(/\r?\n/)[0];
 const tabs=await (await fetch("http://127.0.0.1:"+port+"/json/list")).json();
 const target=tabs.find(t=>t.type==="page");assert.ok(target);
 socket=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{socket.addEventListener("open",resolve,{once:true});socket.addEventListener("error",reject,{once:true});});
 let seq=0;const pending=new Map();
 socket.addEventListener("message",e=>{const msg=JSON.parse(e.data);if(msg.id&&pending.has(msg.id)){const {resolve,reject}=pending.get(msg.id);pending.delete(msg.id);msg.error?reject(Error(JSON.stringify(msg.error))):resolve(msg.result);}});
 const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
 const evalValue=async expression=>(await send("Runtime.evaluate",{expression,returnByValue:true})).result.value;
 await send("Page.enable");await send("Runtime.enable");
 const results=[];
 for(const [role,width,height,label] of [["student",1440,900,"student-desktop"],["student",390,844,"student-narrow"],["owner",1440,900,"owner-desktop"],["owner",390,844,"owner-narrow"]]){
  await send("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});
  await send("Page.navigate",{url:pathToFileURL(join(dir,role+".html")).href});
  for(let i=0;i<60;i++){if(await evalValue("document.readyState==='complete' && Boolean(document.querySelector('.pilot-journey'))"))break;await sleep(100);}
  await sleep(200);
  const metric=await evalValue(`(()=>({viewport:innerWidth,client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,links:document.querySelectorAll('.pilot-journey-nav a').length,icons:[...document.querySelectorAll('.pilot-journey .abdf-icon')].every(e=>getComputedStyle(e).maskImage.includes('data:image/svg+xml')),primary:!!document.querySelector('.pilot-journey-primary'),cardBounds:[...document.querySelectorAll('.pilot-journey-nav a')].every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=document.documentElement.clientWidth+1})}))()`);
  assert.equal(metric.viewport,width);assert.ok(metric.scroll<=metric.client+1,JSON.stringify(metric));assert.equal(metric.links,5);assert.equal(metric.icons,true);assert.equal(metric.primary,true);assert.equal(metric.cardBounds,true);
  const shot=await send("Page.captureScreenshot",{format:"png",captureBeyondViewport:false});writeFileSync(join(dir,label+"-r02.png"),Buffer.from(shot.data,"base64"));
  results.push({view:label,...metric});console.log(JSON.stringify(results.at(-1)));
 }
 writeFileSync(join(dir,"visual-layout-r02.json"),JSON.stringify(results,null,2));console.log("HEADLESS_LAYOUT_4_OF_4_PASS");
 await send("Browser.close").catch(()=>{});
}finally{socket?.close();if(!proc.killed)proc.kill();}
