// OBS-SAT C08. Actual Chrome clock in a disposable profile; no product calls.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {spawn,execFileSync} from "node:child_process";
import assert from "node:assert/strict";
const SCOPE="OBS-SAT-C08-BROWSER-CLOCK-ISOLATED";
const P=Object.freeze({rounds:12,wallUncertaintyMs:4,monoUncertaintyMs:.5,nativeUncertaintyMs:1,driftPpm:100,maxBoundWidthMs:20,maxNativeBracketMs:5000,maxBrowserBracketMs:1000});
const phases=["DETECTED","REQUESTED","ELIGIBLE","CLICK_INVOKED","HANDLER","CLICK_RETURNED","TERMINAL"];
const FT0=116444736000000000n;
const num=x=>typeof x==="number"&&Number.isFinite(x);
const unknown=reason=>({status:"INDETERMINATE",reason});
function guard(e,platform,arch){return platform==="win32"&&arch==="x64"&&e.GITHUB_ACTIONS==="true"&&e.RUNNER_ENVIRONMENT==="github-hosted"&&e.RUNNER_OS==="Windows"&&e.OBS_SAT_LAB_SCOPE===SCOPE&&/^[a-f0-9]{40}$/.test(e.GITHUB_SHA||"")&&e.OBS_SAT_EXPECTED_SHA===e.GITHUB_SHA&&/^[0-9]+$/.test(e.GITHUB_RUN_ID||"")&&!e.GH_TOKEN}
function native(a,id){
  if(!a||a.schema!=="obs-sat-c08-native-anchor/v1"||a.scope!==SCOPE||a.commit!==id.commit||a.runId!==id.runId||a.runAttempt!==id.runAttempt)return null;
  const fields=["qpcBefore","qpcAfter","frequency","fileTime100ns","uptimeBeforeMs","uptimeAfterMs"];
  if(!fields.every(k=>typeof a[k]==="string"&&/^\d{1,20}$/.test(a[k])))return null;
  try{
    const [l,r,f,ft,u0,u1]=fields.map(k=>BigInt(a[k]));
    if(r<l||f<=0n||ft<=FT0||u1<u0||u1-u0>32n)return null;
    const elapsedFt=ft-FT0,utc=Number(elapsedFt/10000n)+Number(elapsedFt%10000n)/10000,width=Number(r-l)*1000/Number(f);
    if(!num(utc)||utc<1e12||width>10||!num(a.widthMs)||Math.abs(width-a.widthMs)>.001)return null;
    return {l,r,f,utc,width,u0,u1};
  }catch{return null}
}
function browserAnchor(a,o){
  if(!a||![a.before,a.after,a.wall].every(num)||a.before<0||a.after<a.before||a.after-a.before>10||a.wall<1e12)return null;
  return {lo:a.wall-P.wallUncertaintyMs-o-a.after,hi:a.wall+P.wallUncertaintyMs-o-a.before,before:a.before,after:a.after};
}
function bounds(before,after,b,id){
  const n=native(before,id),z=native(after,id);
  if(!n||!z||n.f!==z.f||z.l<n.r||z.utc<=n.utc||z.u0<n.u1)return unknown("NATIVE_IDENTITY_OR_ORDER");
  const dt=(Number(z.l-n.l)+(Number(z.r-z.l)-Number(n.r-n.l))/2)*1000/Number(n.f),dw=z.utc-n.utc,du=Number(z.u0-n.u0);
  if(!num(dt)||dt<=0||dt>P.maxNativeBracketMs||Math.abs(dw-dt)>2*P.nativeUncertaintyMs+(n.width+z.width)/2+dt*P.driftPpm/1e6||Math.abs(du-dt)>40)return unknown("NATIVE_CLOCK_DISCONTINUITY");
  if(!b||b.documentNonce!==id.documentNonce||b.attempt!==id.attempt||!num(b.origin)||b.origin<1e12||!Array.isArray(b.events)||b.events.length!==phases.length)return unknown("BROWSER_IDENTITY_OR_EVENTS");
  const o=b.origin,a=browserAnchor(b.before,o),c=browserAnchor(b.after,o);
  if(!a||!c||c.before<a.after||c.after-a.before>P.maxBrowserBracketMs)return unknown("BROWSER_ANCHOR_INVALID");
  const events=[];
  for(let i=0;i<phases.length;i++){
    const e=b.events[i];
    if(!e||e.phase!==phases[i]||e.seq!==i+1||!num(e.monoMs)||e.monoMs<a.after||e.monoMs>c.before||(i&&e.monoMs<b.events[i-1].monoMs))return unknown("EVENT_ORDER_OR_COVERAGE");
    const m=e.monoMs,da=P.driftPpm*(m-a.before)/1e6,dc=P.driftPpm*(c.after-m)/1e6,lo=Math.max(a.lo-da,c.lo-dc),hi=Math.min(a.hi+da,c.hi+dc);
    if(lo>hi)return unknown("BROWSER_CLOCK_DISCONTINUITY");
    const margin=P.monoUncertaintyMs+P.nativeUncertaintyMs,lower=o+m+lo-margin,upper=o+m+hi+margin,width=upper-lower;
    if(!num(lower)||!num(upper)||width<0||width>P.maxBoundWidthMs||lower<n.utc+P.nativeUncertaintyMs+n.width/2||upper>z.utc-P.nativeUncertaintyMs-z.width/2)return unknown("NATIVE_BRACKET_OR_BOUND_WIDTH");
    events.push({phase:e.phase,seq:e.seq,monoMs:m,lowerEpochMs:lower,upperEpochMs:upper,widthMs:width});
  }
  return {status:"OBSERVED_LAB_CLOCK_BOUNDS",nativeElapsedMs:dt,nativeWallElapsedMs:dw,uptimeElapsedMs:du,events,clockVerifiedProduct:false,causalAttribution:"NOT_ESTABLISHED"};
}
function test(){
  let pass=0,fail=0;const check=(name,f)=>{try{assert.equal(f(),true);pass++;console.log("PASS "+name)}catch(e){fail++;console.log("FAIL "+name+" "+e.message)}};
  const id={commit:"a".repeat(40),runId:"123",runAttempt:"1",documentNonce:"fixture",attempt:"attempt-1"},epoch=1796744500000,o=epoch-1000000;
  const anchor=(dt,q)=>({schema:"obs-sat-c08-native-anchor/v1",scope:SCOPE,commit:id.commit,runId:id.runId,runAttempt:id.runAttempt,qpcBefore:String(q),qpcAfter:String(q+1),frequency:"10000",fileTime100ns:String(FT0+BigInt(epoch+dt)*10000n),uptimeBeforeMs:String(10000+dt),uptimeAfterMs:String(10000+dt),widthMs:.1});
  const b=()=>({documentNonce:id.documentNonce,attempt:id.attempt,origin:o,before:{before:999990,after:999990.1,wall:epoch-10},after:{before:1000100,after:1000100.1,wall:epoch+100},events:phases.map((phase,i)=>({phase,seq:i+1,monoMs:1000000+i*10}))});
  const a=()=>anchor(-100,10000),z=()=>anchor(200,13000);
  check("positive bracket exact decimal native timestamps",()=>{const r=bounds(a(),z(),b(),id);return r.status==="OBSERVED_LAB_CLOCK_BOUNDS"&&r.events.every(e=>e.widthMs<=20)&&!r.clockVerifiedProduct});
  check("wrong run identity rejected",()=>bounds({...a(),runId:"wrong"},z(),b(),id).status==="INDETERMINATE");
  check("frequency mismatch rejected",()=>bounds(a(),{...z(),frequency:"20000"},b(),id).status==="INDETERMINATE");
  check("native clock jump rejected",()=>bounds(a(),{...z(),fileTime100ns:String(BigInt(z().fileTime100ns)+10000000n)},b(),id).status==="INDETERMINATE");
  check("native uptime discontinuity rejected",()=>bounds(a(),{...z(),uptimeBeforeMs:"30000",uptimeAfterMs:"30000"},b(),id).status==="INDETERMINATE");
  check("browser document mismatch rejected",()=>bounds(a(),z(),{...b(),documentNonce:"other"},id).status==="INDETERMINATE");
  check("browser wall step rejected",()=>{const x=b();x.after.wall+=100;return bounds(a(),z(),x,id).reason==="BROWSER_CLOCK_DISCONTINUITY"});
  check("missing stage rejected",()=>{const x=b();x.events.pop();return bounds(a(),z(),x,id).status==="INDETERMINATE"});
  check("out of order stage rejected",()=>{const x=b();x.events[2].monoMs=x.events[1].monoMs-1;return bounds(a(),z(),x,id).status==="INDETERMINATE"});
  check("unverified real admission rejected",()=>!guard({},"win32","x64"));
  check("no token in lab guard",()=>!guard({GITHUB_ACTIONS:"true",RUNNER_ENVIRONMENT:"github-hosted",RUNNER_OS:"Windows",OBS_SAT_LAB_SCOPE:SCOPE,GITHUB_SHA:id.commit,OBS_SAT_EXPECTED_SHA:id.commit,GITHUB_RUN_ID:id.runId,GH_TOKEN:"fixture"},"win32","x64"));
  console.log("RESULT "+pass+"/"+(pass+fail)+" FAIL="+fail+" BROWSER_CALLS=0");return fail===0?0:1;
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function getNative(exe){return JSON.parse(execFileSync(exe,["--anchor"],{encoding:"utf8",timeout:5000,maxBuffer:16384,windowsHide:true}).trim())}
async function waitForPort(profile,child){
  const f=path.join(profile,"DevToolsActivePort");
  for(let i=0;i<100;i++){
    if(child.exitCode!==null)throw Error("Chrome exited before local endpoint");
    if(fs.existsSync(f)){const p=Number(fs.readFileSync(f,"utf8").trim().split(/\r?\n/)[0]);if(Number.isInteger(p)&&p>0&&p<=65535)return p;}
    await sleep(100);
  }throw Error("Chrome local endpoint timeout");
}
async function localJson(port,resource){
  const r=await fetch("http://127.0.0.1:"+port+resource,{signal:AbortSignal.timeout(5000),redirect:"error"});if(!r.ok)throw Error("CDP endpoint "+r.status);return await r.json();
}
async function socket(url,port){
  const u=new URL(url);if(u.protocol!=="ws:"||(u.hostname!=="127.0.0.1"&&u.hostname!=="localhost")||Number(u.port)!==port)throw Error("CDP endpoint not local");
  if(typeof WebSocket!=="function")throw Error("WebSocket runtime unavailable");
  const s=new WebSocket(url),pending=new Map();let id=0;
  await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error("CDP open timeout")),5000);s.addEventListener("open",()=>{clearTimeout(t);resolve()},{once:true});s.addEventListener("error",()=>{clearTimeout(t);reject(Error("CDP open error"))},{once:true})});
  s.addEventListener("message",e=>{try{const m=JSON.parse(e.data);if(!pending.has(m.id))return;const q=pending.get(m.id);pending.delete(m.id);clearTimeout(q.timer);if(m.error)q.reject(Error("CDP "+m.error.code));else q.resolve(m.result);}catch{}});
  function call(method,params={}){return new Promise((resolve,reject)=>{const key=++id,timer=setTimeout(()=>{pending.delete(key);reject(Error("CDP request timeout"))},5000);pending.set(key,{resolve,reject,timer});s.send(JSON.stringify({id:key,method,params}))})}
  return {call,close(){for(const q of pending.values()){clearTimeout(q.timer);q.reject(Error("CDP closed"))}pending.clear();s.close()}};
}
async function evaluate(c,expression){const r=await c.call("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails||!r.result||!("value" in r.result))throw Error("Chrome fixture evaluation failed");return r.result.value}
async function browserFixture(doc,attempt){
  if(location.href!=="about:blank")throw Error("not isolated blank");
  if(window.__obsSatDocument!==undefined&&window.__obsSatDocument!==doc)throw Error("document changed");
  window.__obsSatDocument=doc;
  const anchor=()=>{const before=performance.now(),wall=Date.now(),after=performance.now();return {before,wall,after}};
  const events=[],mark=phase=>events.push({phase,seq:events.length+1,monoMs:performance.now()});
  const before=anchor();mark("DETECTED");await Promise.resolve();mark("REQUESTED");
  await new Promise(r=>setTimeout(r,20));mark("ELIGIBLE");
  const button=document.createElement("button");button.addEventListener("click",()=>mark("HANDLER"),{once:true});document.body.append(button);
  mark("CLICK_INVOKED");button.click();mark("CLICK_RETURNED");button.remove();
  await new Promise(r=>setTimeout(r,40));mark("TERMINAL");
  const after=anchor();return {documentNonce:doc,attempt,origin:performance.timeOrigin,before,after,events};
}
async function lab(){
  if(!guard(process.env,process.platform,process.arch))throw Error("BLOCKED_UNADMITTED_LAB");
  const lab=process.env.OBS_SAT_LAB_DIR;if(!lab||!process.env.RUNNER_TEMP||!path.resolve(lab).toLowerCase().startsWith(path.resolve(process.env.RUNNER_TEMP).toLowerCase()+path.sep))throw Error("lab path");
  const exe=path.join(lab,"ObsSatBrowserClockAnchorLab.exe");
  const chrome=[process.env.ProgramFiles&&path.join(process.env.ProgramFiles,"Google","Chrome","Application","chrome.exe"),process.env["ProgramFiles(x86)"]&&path.join(process.env["ProgramFiles(x86)"],"Google","Chrome","Application","chrome.exe")].filter(Boolean).find(p=>fs.existsSync(p));
  if(!chrome)throw Error("Chrome not available in admitted runner");
  const profile=fs.mkdtempSync(path.join(lab,"chrome-disposable-")),documentNonce=crypto.randomBytes(16).toString("hex");
  const child=spawn(chrome,["--headless=new","--disable-gpu","--no-first-run","--no-default-browser-check","--disable-background-networking","--disable-component-update","--disable-sync","--disable-default-apps","--no-proxy-server","--remote-debugging-address=127.0.0.1","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{windowsHide:true,stdio:["ignore","ignore","ignore"]});
  let c=null,cleanup="NOT_ESTABLISHED";const records=[];let browserVersion=null,err=null;
  try{
    const port=await waitForPort(profile,child),v=await localJson(port,"/json/version");browserVersion=v.Browser;
    if(typeof browserVersion!=="string"||!browserVersion.includes("Chrome/"))throw Error("expected Chrome");
    const pages=(await localJson(port,"/json/list")).filter(x=>x.type==="page"&&x.url==="about:blank");if(pages.length!==1)throw Error("isolated blank target not unique");
    c=await socket(pages[0].webSocketDebuggerUrl,port);
    const base={commit:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,runAttempt:process.env.GITHUB_RUN_ATTEMPT,documentNonce};
    for(let i=0;i<P.rounds;i++){
      const identity={...base,attempt:"C08-"+(i+1)};
      const before=getNative(exe),browser=await evaluate(c,"("+browserFixture.toString()+")("+JSON.stringify(documentNonce)+","+JSON.stringify(identity.attempt)+")"),after=getNative(exe);
      const evaluation=bounds(before,after,browser,identity);records.push({identity,before,after,browser,evaluation});await sleep(50);
    }
  }catch(e){err=String(e.message).slice(0,500)}
  finally{
    if(c)c.close();
    if(child.pid&&child.exitCode===null){try{execFileSync("taskkill.exe",["/PID",String(child.pid),"/T","/F"],{encoding:"utf8",timeout:5000,windowsHide:true});cleanup="OWN_CHROME_TREE_TERMINATED"}catch{cleanup="RUNNER_CLEANUP_REQUIRED"}}else cleanup="OWN_PROCESS_ALREADY_EXITED";
  }
  const good=records.filter(r=>r.evaluation.status==="OBSERVED_LAB_CLOCK_BOUNDS"),widths=good.flatMap(r=>r.evaluation.events.map(e=>e.widthMs));
  const complete=!err&&records.length===P.rounds&&good.length===P.rounds&&cleanup!=="RUNNER_CLEANUP_REQUIRED";
  return {schema:"obs-sat-c08-browser-clock-lab/v1",scope:SCOPE,commit:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,runAttempt:process.env.GITHUB_RUN_ATTEMPT,browserVersion,policy:P,recordsCount:records.length,validRounds:good.length,validEvents:widths.length,maxBoundWidthMs:widths.length?Math.max(...widths):null,clockBoundType:"CONDITIONAL_ON_PREREGISTERED_RESOLUTION_AND_DRIFT_BUDGETS_NOT_ABSOLUTE_CALIBRATION",result:complete?"LAB_CLOCK_ALIGNMENT_PASS":"LAB_CLOCK_ALIGNMENT_INCOMPLETE",productClockVerification:"NOT_ESTABLISHED",causality:"NOT_ESTABLISHED",stageSource:"REAL_CHROME_LOCAL_SYNTHETIC_DOM_FIXTURE",cleanup,error:err,records};
}
if(process.argv.length!==3){console.error("invalid arguments");process.exitCode=64}
else if(process.argv[2]==="--self-test")process.exitCode=test();
else if(process.argv[2]==="--lab"){try{const out=await lab();console.log(JSON.stringify(out,null,2));process.exitCode=out.result==="LAB_CLOCK_ALIGNMENT_PASS"?0:2}catch(e){console.error(String(e.message));process.exitCode=1}}
else process.exitCode=64;