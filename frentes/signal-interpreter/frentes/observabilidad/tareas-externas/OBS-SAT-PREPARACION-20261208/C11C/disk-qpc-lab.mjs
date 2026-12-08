// OBS-SAT C11C. Actual Chrome clock in a disposable profile; no product calls.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {spawn,execFileSync} from "node:child_process";
import assert from "node:assert/strict";
import readline from "node:readline";
const SCOPE="OBS-SAT-C11C-DISK-QPC-ISOLATED";
const FACTOR=process.env.OBS_SAT_FACTOR||"disk",FACTORS=["disk"];
const P=Object.freeze({rounds:24,pairs:4,intervalsPerBlock:3,preflightSamples:3,measurementBoundarySequence:4,nominalCadenceMs:1050,minimumPressureStabilizationMs:250,manipulationMinPp:30,cpuPressureMedianMinPct:85,cpuEveryIntervalMinPct:75,memoryMiB:512,memoryDropMinMiB:128,memoryReferenceMaxMiB:128,diskChunkBytes:262144,diskMaxBytesPerBlock:67108864,diskMinWriteRateDelta:5,diskMinWorkerMiBps:2,agreementMedianMaxPp:5,agreementMaxPp:15,providerToleranceMs:10,coarseWitnessBudgetMs:20,rawRateAbsoluteErrorMax:0.05,wallUncertaintyMs:4,monoUncertaintyMs:.5,nativeUncertaintyMs:1,driftPpm:100,maxBoundWidthMs:20,maxNativeBracketMs:5000,maxBrowserBracketMs:1000});
const phases=["DETECTED","REQUESTED","ELIGIBLE","CLICK_INVOKED","HANDLER","CLICK_RETURNED","TERMINAL"];
const FT0=116444736000000000n;
const num=x=>typeof x==="number"&&Number.isFinite(x);
const unknown=reason=>({status:"INDETERMINATE",reason});
function guard(e,platform,arch){return platform==="win32"&&arch==="x64"&&e.GITHUB_ACTIONS==="true"&&e.RUNNER_ENVIRONMENT==="github-hosted"&&e.RUNNER_OS==="Windows"&&e.OBS_SAT_LAB_SCOPE===SCOPE&&/^[a-f0-9]{40}$/.test(e.GITHUB_SHA||"")&&e.OBS_SAT_EXPECTED_SHA===e.GITHUB_SHA&&/^[0-9]+$/.test(e.GITHUB_RUN_ID||"")&&!e.GH_TOKEN}
function native(a,id){
  if(!a||a.schema!=="obs-sat-c11c-native-anchor/v1"||a.scope!==SCOPE||a.commit!==id.commit||a.runId!==id.runId||a.runAttempt!==id.runAttempt||a.factor!==id.factor)return null;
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
  const id={commit:"a".repeat(40),runId:"123",runAttempt:"1",factor:FACTOR,documentNonce:"fixture",attempt:"attempt-1"},epoch=1796744500000,o=epoch-1000000;
  const anchor=(dt,q)=>({schema:"obs-sat-c11c-native-anchor/v1",scope:SCOPE,commit:id.commit,runId:id.runId,runAttempt:id.runAttempt,factor:FACTOR,qpcBefore:String(q),qpcAfter:String(q+1),frequency:"10000",fileTime100ns:String(FT0+BigInt(epoch+dt)*10000n),uptimeBeforeMs:String(10000+dt),uptimeAfterMs:String(10000+dt),widthMs:.1});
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

  check("reference exact deltas",()=>referenceCpu({idle:"100",kernel:"100",user:"100"},{idle:"140",kernel:"150",user:"150"})===60);
  check("reference regression rejected",()=>referenceCpu({idle:"100",kernel:"100",user:"100"},{idle:"99",kernel:"150",user:"150"})===null);
  check("empty experiment fails closed",()=>summary([]).pass===false);
  check("balanced prespecified order",()=>ORDERS.length===4&&ORDERS.filter(x=>x[0]==="pressure").length===2&&ORDERS.every(x=>x.length===2&&x.includes("pressure")&&x.includes("idle")));
  check("fixed preflight does not reduce measured denominator",()=>P.preflightSamples===3&&P.measurementBoundarySequence===4&&P.rounds===8*P.intervalsPerBlock);
  check("missing source identity rejected",()=>association({}, {},{}, {block:"C11C-1"},"idle").reason==="SOURCE_OR_SEQUENCE");
  check("factor unknown and missing rows fail closed",()=>["cpu-high","memory","disk","unknown"].every(f=>!factorCriteria(f,[],[]).pass));
  check("factor bounds preserved",()=>P.cpuPressureMedianMinPct===85&&P.cpuEveryIntervalMinPct===75&&P.memoryMiB===512&&P.diskMaxBytesPerBlock===67108864&&P.diskMinWorkerMiBps===2);
  check("different factor anchor rejected",()=>bounds({...a(),factor:"other"},z(),b(),id).status==="INDETERMINATE");
  check("missing raw provider diagnostics fail closed",()=>!diagnosticValid({provider:"1"}));
  check("raw rejected provider not promoted",()=>!diagnosticValid({provider:"1",providerDiagnostic:{raw:"1",inBracket:false,wallContinuous:true,nativeBracket:true,collectWidthMs:1}}));
  check("auxiliary missing bracket fails closed",()=>!auxiliaryReference({},"memoryReference",25));
  check("raw proof exact denominator",()=>SOURCE_PROOF.qpcWitnesses===80&&SOURCE_PROOF.ratePairs===76);
  check("coarse exact witness rule",()=>{const p={currentBefore:{before:"1000",after:"1001",frequency:"10000",fileTime:String(FT0+20000000000000n),widthMs:.1},currentAfter:{before:"1010",after:"1011",frequency:"10000",fileTime:String(FT0+20000000010000n),widthMs:.1},providerDiagnostic:{nativeBracket:true,wallContinuous:true,collectWidthMs:1.1,coarseBefore:String(FT0+19999999850000n),coarseAfter:String(FT0+19999999850000n)}};return stampMode(p.providerDiagnostic.coarseBefore,p)==="EXACT_COARSE_WITNESS"&&stampMode(String(BigInt(p.providerDiagnostic.coarseBefore)+1n),p)==="REJECTED"});
  check("no timestamp mode without full diagnostic",()=>stampMode("1",{})==="REJECTED");
  check("rate witness rejects wrong type, frequency, and stale tick",()=>{const s={currentBefore:{before:"1000",after:"1001",frequency:"10000",fileTime:String(FT0+20000000000000n),widthMs:.1},currentAfter:{before:"1010",after:"1011",frequency:"10000",fileTime:String(FT0+20000000010000n),widthMs:.1}};const r={code:0,status:0,type:0x10410400,timeBaseCode:0,timeBase:"10000",first:"10",second:"1005"};return rawRateWitness(s,r)&&!rawRateWitness(s,{...r,type:0x10000})&&!rawRateWitness(s,{...r,timeBase:"1000"})&&!rawRateWitness(s,{...r,second:"999"})});
  check("no raw witness without positive counter data",()=>!rawRateWitness({},{}));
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

// Conditional time containment; never interpolate an individual CPU spike from a rate interval.
const ORDERS=[["idle","pressure"],["pressure","idle"],["pressure","idle"],["idle","pressure"]];
const finite=n=>typeof n==="number"&&Number.isFinite(n);
function median(xs){if(!xs.length||xs.some(x=>!finite(x)))return null;const v=xs.slice().sort((a,b)=>a-b),i=Math.floor(v.length/2);return v.length%2?v[i]:(v[i-1]+v[i])/2}
function point(a){
  if(!a||!["before","after","frequency","fileTime"].every(k=>typeof a[k]==="string"&&/^\d{1,20}$/.test(a[k])))return null;
  try{
    const l=BigInt(a.before),r=BigInt(a.after),f=BigInt(a.frequency),ft=BigInt(a.fileTime),w=Number(r-l)*1000/Number(f);
    if(r<l||f<=0n||ft<=FT0||!finite(w)||w>10||!finite(a.widthMs)||Math.abs(w-a.widthMs)>.001)return null;
    return {l,r,f,ft,epoch:Number(ft-FT0)/10000,w};
  }catch{return null}
}
function samePoint(a,b){return a&&b&&a.l===b.l&&a.r===b.r&&a.f===b.f&&a.ft===b.ft}
function elapsed(a,b){
  if(!a||!b||a.f!==b.f||b.l<a.r)return null;
  const dt=Number(b.l-a.l)*1000/Number(a.f)+(b.w-a.w)/2;
  if(!finite(dt)||dt<=0||Math.abs((b.epoch-a.epoch)-dt)>10+(a.w+b.w)/2)return null;
  return dt;
}
function referenceCpu(a,b){
  try{
    const keys=["idle","kernel","user"];
    if(!a||!b||!keys.every(k=>typeof a[k]==="string"&&typeof b[k]==="string"&&/^\d{1,20}$/.test(a[k])&&/^\d{1,20}$/.test(b[k])))return null;
    const d=keys.map(k=>BigInt(b[k])-BigInt(a[k]));
    const total=d[1]+d[2];return d.some(x=>x<0n)||total<=0n||d[0]>total?null:100*Number(total-d[0])/Number(total);
  }catch{return null}
}
function sourceMatches(s,id,condition){return s&&s.scope===SCOPE&&s.commit===id.commit&&s.runId===id.runId&&s.runAttempt===id.runAttempt&&s.block===id.block&&s.condition===condition&&s.factor===id.factor}
const RAW_KEYS=["cpu.totalPct","disk.readOpsPerSec","disk.writeOpsPerSec","mem.availableMB"];
function stampMode(value,s){
  const a=point(s.currentBefore),b=point(s.currentAfter),d=s.providerDiagnostic;
  if(!a||!b||!d||elapsed(a,b)===null||b.ft<a.ft||d.nativeBracket!==true||d.wallContinuous!==true||!finite(d.collectWidthMs)||d.collectWidthMs<0||d.collectWidthMs>10||typeof value!=="string"||!/^\d{1,20}$/.test(value))return "REJECTED";
  try{
    const t=BigInt(value);
    if(t<=FT0)return "REJECTED";
    if(t>=a.ft-100000n&&t<=b.ft+100000n)return "PREVIOUS_TOLERANCE";
    const l=BigInt(d.coarseBefore),r=BigInt(d.coarseAfter);
    if(t<a.ft-100000n&&l>FT0&&r>=l&&l>=a.ft-200000n&&r<=b.ft+10000n&&(t===l||t===r))return "EXACT_COARSE_WITNESS";
  }catch{}
  return "REJECTED";
}
const DISK_KEYS=["disk.readOpsPerSec","disk.writeOpsPerSec"];
const SOURCE_PROOF=Object.freeze({calibrationCommit:"9b6861f85f240e4c3c44494eda2cca2efe089418",runId:"48159155099",artifactId:16213053717,zipSha256:"f07568ac10a0fd823510f17ad7f5fc37be5edd337b1e987fc5963dcac320b4af",independentReceiptSha256:"360483d187ec7f16e2c1f84e88c61ea8e70765c591a1f1f779de51d8827349f2",qpcWitnesses:80,ratePairs:76,coarseExactOutsideOldTolerance:true});
function rawNumber(x){return typeof x==="string"&&/^\d{1,20}$/.test(x)?BigInt(x):null}
function rawRateWitness(s,r){
  const a=point(s.currentBefore),b=point(s.currentAfter);
  if(!a||!b||!r||r.code!==0||(r.status!==0&&r.status!==1)||r.timeBaseCode!==0||![0x10410400,0x10410500].includes(r.type))return false;
  const t=rawNumber(r.second),f=rawNumber(r.timeBase),v=rawNumber(r.first);
  return t!==null&&v!==null&&f!==null&&f===a.f&&f===b.f&&t>=a.l&&t<=b.r&&b.l>=a.r;
}
function rawRate(pr,s,k){
  const a=pr.providerDiagnostic.rawStamps[k],b=s.providerDiagnostic.rawStamps[k];
  if(!rawRateWitness(pr,a)||!rawRateWitness(s,b)||a.type!==b.type||a.timeBase!==b.timeBase)return null;
  const d=rawNumber(b.first)-rawNumber(a.first),t=rawNumber(b.second)-rawNumber(a.second),f=rawNumber(b.timeBase);
  if(d<0n||t<=0n)return null;
  const dt=Number(t)*1000/Number(f),rate=Number(d)*Number(f)/Number(t);
  return finite(dt)&&dt>=1000&&dt<=1500&&finite(rate)&&rate>=0?rate:null;
}
function diagnosticValid(s){
  const d=s?.providerDiagnostic;
  if(!d||typeof d.raw!=="string"||d.raw!==s.provider||s.collectStatus!==0)return false;
  const mode=stampMode(d.raw,s);
  if(mode==="REJECTED"||mode!==d.mode||d.inBracket!==(mode==="PREVIOUS_TOLERANCE"))return false;
  return RAW_KEYS.every(k=>{
    const r=d.rawStamps?.[k],t=rawNumber(r?.time);
    if(!r||r.code!==0||(r.status!==0&&r.status!==1)||t===null||t<=FT0)return false;
    if(DISK_KEYS.includes(k))return r.mode==="QPC_RATE_WITNESS"&&rawRateWitness(s,r);
    if(k==="mem.availableMB")return r.mode==="CONTEXT_REFERENCE_ONLY";
    return stampMode(r.time,s)!=="REJECTED"&&stampMode(r.time,s)===r.mode;
  });
}
function auxiliaryReference(s,key,limit){
  const a=point(s[key]?.before),b=point(s[key]?.after),p=point(s.currentBefore),r=point(s.reference?.before);
  return !!(a&&b&&p&&r&&a.f===b.f&&b.f===p.f&&p.f===r.f&&elapsed(a,b)!==null&&b.r<=r.l&&r.r<=p.l&&p.epoch-a.epoch>=0&&p.epoch-a.epoch<=limit);
}
function association(pr,s,e,id,condition){
  const bad=reason=>({status:"INDETERMINATE",reason});
  if(!sourceMatches(pr,id,condition)||!sourceMatches(s,id,condition)||pr.schema!=="obs-sat-c11c-sample/v1"||s.schema!==pr.schema||!Number.isInteger(s.seq)||s.seq!==pr.seq+1||s.session!==pr.session||typeof s.session!=="string"||!s.session||s.segment!==pr.segment||s.cores!==pr.cores||!Number.isInteger(s.cores)||s.cores<2||s.cores>4||s.state!=="VALID_INTERVAL"||s.collectStatus!==0||pr.collectStatus!==0||pr.state!=="VALID_INTERVAL"||pr.seq<4||s.seq>7||pr.phase!==(pr.seq===4?"MEASUREMENT_BOUNDARY":"MEASURED_END")||s.phase!=="MEASURED_END")return bad("SOURCE_OR_SEQUENCE");
  const pb=point(pr.currentBefore),pa=point(pr.currentAfter),cb=point(s.currentBefore),ca=point(s.currentAfter);
  const d=elapsed(pa,ca);
  if(!diagnosticValid(pr)||!diagnosticValid(s))return bad("PROVIDER_DIAGNOSTIC");
  if(!samePoint(pb,point(s.prevBefore))||!samePoint(pa,point(s.prevAfter))||!pb||!pa||!cb||!ca||!elapsed(pb,pa)||!elapsed(cb,ca)||d===null||d<1000||d>1500||!finite(s.durationMs)||Math.abs(s.durationMs-d)>.05)return bad("NATIVE_INTERVAL");
  if(typeof pr.provider!=="string"||typeof s.provider!=="string"||!/^\d{1,20}$/.test(pr.provider)||!/^\d{1,20}$/.test(s.provider))return bad("PROVIDER_TIME");
  const pt=Number(BigInt(pr.provider)-FT0)/10000,ct=Number(BigInt(s.provider)-FT0)/10000;
  // Per-counter timestamps must advance; no reuse of an old raw sample.
  if(ct<=pt||RAW_KEYS.some(k=>BigInt(s.providerDiagnostic.rawStamps[k].time)<=BigInt(pr.providerDiagnostic.rawStamps[k].time)))return bad("PROVIDER_OR_COUNTER_TIME_ORDER");
  const r0=point(pr.reference?.before),r1=point(pr.reference?.after),r2=point(s.reference?.before),r3=point(s.reference?.after);
  if(!elapsed(r0,r1)||!elapsed(r2,r3)||!elapsed(r1,r3)||r1.r>pb.l||r3.r>cb.l||pb.epoch-r0.epoch>25||cb.epoch-r2.epoch>25)return bad("REFERENCE_BRACKET");
  if(!auxiliaryReference(pr,"memoryReference",25)||!auxiliaryReference(s,"memoryReference",25)||![pr,s].every(r=>finite(r.availableRefMB)&&r.availableRefMB>=0&&r.metrics?.["mem.availableMB"]?.quality==="VALID"&&finite(r.metrics["mem.availableMB"].value)&&Math.abs(r.metrics["mem.availableMB"].value-r.availableRefMB)<=P.memoryReferenceMaxMiB))return bad("MEMORY_CONTEXT_REFERENCE");
  if(id.factor==="disk"&&(!auxiliaryReference(pr,"loadReference",25)||!auxiliaryReference(s,"loadReference",25)))return bad("DISK_REFERENCE_BRACKET");
  const cpu=referenceCpu(pr.reference,s.reference),ms=s.metrics;
  const count=n=>typeof n==="string"&&/^\d{1,20}$/.test(n)?Number(n):NaN;
  const wb0=count(pr.loadBytes),wb1=count(s.loadBytes),wo0=count(pr.loadOps),wo1=count(s.loadOps),alloc0=count(pr.allocatedBytes),alloc1=count(s.allocatedBytes);
  if(typeof s.volume!=="string"||!/^([A-Z]):$/.test(s.volume)||s.volume!==pr.volume||![wb0,wb1,wo0,wo1,alloc0,alloc1].every(Number.isSafeInteger)||wb1<wb0||wo1<wo0||wb1>P.diskMaxBytesPerBlock||wb1!==wo1*P.diskChunkBytes||wb0!==wo0*P.diskChunkBytes||!finite(s.availableRefMB)||s.availableRefMB<0)return bad("LOAD_PROVENANCE");
  if(condition==="idle"||id.factor==="cpu-high"){if(wb1||wo1||alloc0||alloc1)return bad("UNEXPECTED_LOAD")}
  if(condition==="pressure"&&id.factor==="memory"&&(alloc0!==P.memoryMiB*1048576||alloc1!==alloc0||wb1||wo1))return bad("MEMORY_HOLD");
  if(condition==="pressure"&&id.factor==="disk"&&(alloc0||alloc1))return bad("DISK_LOAD_IDENTITY");
  const valid=(k,min,max)=>ms?.[k]?.quality==="VALID"&&finite(ms[k].value)&&ms[k].value>=min&&ms[k].value<=max;
  const disk=(rate,lat)=>valid(rate,0,1e9)&&(ms[rate].value===0?ms?.[lat]?.quality==="NO_IO"&&ms[lat].value===null:valid(lat,0,1e9));
  const cores=Object.keys(ms??{}).filter(k=>k.startsWith("cpu.logical."));
  if(cpu===null||!valid("cpu.totalPct",0,100)||cores.length!==s.cores||cores.some(k=>!valid(k,0,100))||!valid("mem.availableMB",0,1e9)||!valid("mem.commitPct",0,100)||!valid("mem.pagesInputPerSec",0,1e9)||!disk("disk.readOpsPerSec","disk.readMs")||!disk("disk.writeOpsPerSec","disk.writeMs"))return bad("METRIC_QUALITY");
  const readRate=rawRate(pr,s,"disk.readOpsPerSec"),writeRate=rawRate(pr,s,"disk.writeOpsPerSec");
  if(readRate===null||writeRate===null||Math.abs(readRate-ms["disk.readOpsPerSec"].value)>P.rawRateAbsoluteErrorMax||Math.abs(writeRate-ms["disk.writeOpsPerSec"].value)>P.rawRateAbsoluteErrorMax)return bad("RAW_RATE_AGREEMENT");
  const prevTimes=RAW_KEYS.map(k=>Number(BigInt(pr.providerDiagnostic.rawStamps[k].time)-FT0)/10000),curTimes=RAW_KEYS.map(k=>Number(BigInt(s.providerDiagnostic.rawStamps[k].time)-FT0)/10000);
  // Never narrow the conservative C10 envelope: include all essential timestamp witnesses.
  const lower=Math.max(pa.epoch,pt,...prevTimes,point(pr.memoryReference.after).epoch)+P.providerToleranceMs+P.nativeUncertaintyMs+pa.w/2,upper=Math.min(cb.epoch,ct,...curTimes,point(s.memoryReference.before).epoch)-P.providerToleranceMs-P.nativeUncertaintyMs-cb.w/2;
  if(!e||e.status!=="OBSERVED_LAB_CLOCK_BOUNDS"||!Array.isArray(e.events)||e.events.length!==7||e.events.some(x=>!finite(x.lowerEpochMs)||!finite(x.upperEpochMs)||x.lowerEpochMs<lower||x.upperEpochMs>upper))return bad("EVENT_NOT_CONTAINED");
  const ev=e.events,t=ev.map(x=>x.monoMs);
  return {status:"CONTEMPORANEOUS_INTERVAL",rawReadOpsPerSec:readRate,rawWriteOpsPerSec:writeRate,rawRateMaxError:Math.max(Math.abs(readRate-ms["disk.readOpsPerSec"].value),Math.abs(writeRate-ms["disk.writeOpsPerSec"].value)),memoryTiming:"INDEPENDENT_REFERENCE_CONTEXT_ONLY",lowerEpochMs:lower,upperEpochMs:upper,cpuPct:ms["cpu.totalPct"].value,referenceCpuPct:cpu,referenceAbsErrorPp:Math.abs(ms["cpu.totalPct"].value-cpu),maxCorePct:Math.max(...cores.map(k=>ms[k].value)),availableMB:ms["mem.availableMB"].value,availableRefMB:s.availableRefMB,memoryAbsErrorMiB:Math.abs(ms["mem.availableMB"].value-s.availableRefMB),committedPct:ms["mem.commitPct"].value,pagesInputPerSec:ms["mem.pagesInputPerSec"].value,diskWriteOpsPerSec:ms["disk.writeOpsPerSec"].value,diskWriteMs:ms["disk.writeMs"].value,workerMiBps:(wb1-wb0)/1048576/(d/1000),workerOps:wo1-wo0,stageMs:{total:t[6]-t[0],requestedToEligible:t[2]-t[1],clickSynchronous:t[5]-t[3],clickReturnToTerminal:t[6]-t[5]},clockMaxWidthMs:Math.max(...ev.map(x=>x.widthMs))};
}
function workerCovers(block,done){
  const id=block.identity,condition=block.condition;
  if(!sourceMatches(done,id,condition)||done.schema!=="obs-sat-c11c-block-done/v1"||done.workerStopped!==true||block.samples.length!==7||done.cores!==block.samples[0].cores||done.volume!==block.samples[0].volume||!Array.isArray(done.workers))return false;
  if(condition==="idle")return done.workers.length===0;
  const preflightEnd=point(block.samples[2].currentAfter),first=point(block.samples[3].currentBefore),last=point(block.samples[6].currentAfter),expected=id.factor==="cpu-high"?done.cores:1;
  const n=x=>typeof x==="string"&&/^\d{1,20}$/.test(x)?Number(x):NaN;
  return done.workers.length===expected&&done.workers.every((w,k)=>{
    const start=point(w.start),end=point(w.end),it=n(w.iterations),bytes=n(w.bytes),ops=n(w.ops),alloc=n(w.allocatedBytes);
    if(!w.stopped||!w.cleanup||w.index!==k||!start||!end||!preflightEnd||!first||!last||start.f!==preflightEnd.f||start.f!==first.f||end.f!==last.f||start.l<preflightEnd.r||start.r>=first.l||Number(first.l-start.r)*1000/Number(start.f)<P.minimumPressureStabilizationMs||end.l<=last.r||elapsed(start,end)===null||elapsed(start,end)>6500||![it,bytes,ops,alloc].every(Number.isSafeInteger))return false;
    if(id.factor==="cpu-high")return it>0&&bytes===0&&ops===0&&alloc===0;
    if(id.factor==="memory")return it===0&&bytes===0&&ops===0&&alloc===P.memoryMiB*1048576;
    return it===0&&alloc===0&&bytes>0&&bytes<=P.diskMaxBytesPerBlock&&bytes===ops*P.diskChunkBytes&&bytes>=n(block.samples[6].loadBytes);
  });
}
function factorCriteria(factor,good,pairs){
  const idle=good.filter(r=>r.condition==="idle").map(r=>r.association),pressure=good.filter(r=>r.condition==="pressure").map(r=>r.association);
  const m=(a,k)=>median(a.map(x=>x[k])),cpuMed=m(pressure,"cpuPct"),cpuIdle=m(idle,"cpuPct"),availIdle=m(idle,"availableMB"),availPressure=m(pressure,"availableMB"),writeIdle=m(idle,"diskWriteOpsPerSec"),writePressure=m(pressure,"diskWriteOpsPerSec");
  const cpuDelta=cpuMed===null||cpuIdle===null?null:cpuMed-cpuIdle,drop=availIdle===null||availPressure===null?null:availIdle-availPressure,writeDelta=writeIdle===null||writePressure===null?null:writePressure-writeIdle;
  const memoryErrors=good.map(r=>r.association.memoryAbsErrorMiB),memoryAgreement=memoryErrors.length===24&&memoryErrors.every(x=>finite(x)&&x<=P.memoryReferenceMaxMiB);
  const minCpu=pressure.length?Math.min(...pressure.map(x=>x.cpuPct)):null,minMiBps=pressure.length?Math.min(...pressure.map(x=>x.workerMiBps)):null;
  const full=idle.length===12&&pressure.length===12&&pairs.length===4;
  const pass=full&&(factor==="cpu-high"?cpuDelta>=P.manipulationMinPp&&cpuMed>=P.cpuPressureMedianMinPct&&minCpu>=P.cpuEveryIntervalMinPct&&pairs.every(p=>p.cpuDeltaPp>=P.manipulationMinPp):factor==="memory"?drop>=P.memoryDropMinMiB&&memoryAgreement&&pairs.every(p=>p.availableDropMiB>=P.memoryDropMinMiB):factor==="disk"?writeDelta>=P.diskMinWriteRateDelta&&minMiBps>=P.diskMinWorkerMiBps&&pairs.every(p=>p.diskWriteDelta>=P.diskMinWriteRateDelta):false);
  return {factor,full,pass,pressureMinCpuPct:minCpu,availableIdleMedianMB:availIdle,availablePressureMedianMB:availPressure,availableDropMiB:drop,memoryReferenceMaxErrorMiB:memoryErrors.length?Math.max(...memoryErrors):null,memoryAgreement,diskIdleMedianWriteOpsPerSec:writeIdle,diskPressureMedianWriteOpsPerSec:writePressure,diskWriteDelta:writeDelta,pressureMinWorkerMiBps:minMiBps};
}
function summary(blocks){
  const good=blocks.flatMap(b=>b.records.filter(r=>r.association?.status==="CONTEMPORANEOUS_INTERVAL"));
  const expected=ORDERS.flat(),complete=blocks.length===8&&blocks.every((b,i)=>b.condition===expected[i]&&b.pair===1+Math.floor(i/2)&&b.samples.length===7&&b.samples.every((s,k)=>s.seq===k+1&&s.phase===(k<3?"PREFLIGHT":k===3?"MEASUREMENT_BOUNDARY":"MEASURED_END")&&sourceMatches(s,b.identity,b.condition))&&b.records.length===3&&!b.error&&b.workerCoverage===true&&b.exitCode===0)&&good.length===24;
  const cpus=c=>good.filter(r=>r.condition===c).map(r=>r.association.cpuPct);
  const idleMedian=median(cpus("idle")),pressureMedian=median(cpus("pressure")),manipulation=idleMedian===null||pressureMedian===null?null:pressureMedian-idleMedian;
  const errs=good.map(r=>r.association.referenceAbsErrorPp);
  const pairs=[];
  for(let i=1;i<=4;i++){
    const a=blocks.find(b=>b.pair===i&&b.condition==="idle"),b=blocks.find(b=>b.pair===i&&b.condition==="pressure");
    if(!a||!b||[a,b].some(z=>z.records.length!==3||z.records.some(r=>r.association.status!=="CONTEMPORANEOUS_INTERVAL")))continue;
    const m=(z,k)=>median(z.records.map(r=>r.association.stageMs[k]));
    const v=(z,k)=>median(z.records.map(r=>r.association[k]));
    pairs.push({pair:i,cpuDeltaPp:v(b,"cpuPct")-v(a,"cpuPct"),availableDropMiB:v(a,"availableMB")-v(b,"availableMB"),diskWriteDelta:v(b,"diskWriteOpsPerSec")-v(a,"diskWriteOpsPerSec"),stageDeltaMs:Object.fromEntries(["total","requestedToEligible","clickSynchronous","clickReturnToTerminal"].map(k=>[k,m(b,k)-m(a,k)]))});
  }
  const agreement=errs.length===24&&median(errs)<=P.agreementMedianMaxPp&&Math.max(...errs)<=P.agreementMaxPp;
  const factorEvidence=factorCriteria(FACTOR,good,pairs),manipulationPass=factorEvidence.pass;
  return {factorEvidence,preflightCaptured:blocks.reduce((n,b)=>n+b.samples.filter(s=>s.phase==="PREFLIGHT").length,0),preflightInvalid:blocks.flatMap(b=>b.samples.filter(s=>s.phase==="PREFLIGHT"&&s.state!=="WARMUP"&&s.state!=="VALID_INTERVAL").map(s=>({block:b.identity.block,seq:s.seq,state:s.state,segment:s.segment}))),validBlocks:blocks.filter(b=>!b.error&&b.workerCoverage===true&&b.records.length===3&&b.records.every(r=>r.association.status==="CONTEMPORANEOUS_INTERVAL")).length,validIntervals:good.length,validEvents:good.length*7,idleMedianCpuPct:idleMedian,pressureMedianCpuPct:pressureMedian,manipulationPp:manipulation,manipulationPass,referenceMedianAbsErrorPp:median(errs),referenceMaxAbsErrorPp:errs.length?Math.max(...errs):null,agreement,pairs,medianPairedTotalDeltaMs:median(pairs.map(p=>p.stageDeltaMs.total)),maxClockBoundMs:good.length?Math.max(...good.map(r=>r.association.clockMaxWidthMs)):null,pass:complete&&agreement&&manipulationPass&&pairs.length===4};
}
async function collectBlock(exe,client,base,pair,position,condition){
  const identity={...base,block:"C11C-"+((pair-1)*2+position)};
  const b={identity,pair,position,condition,samples:[],records:[],done:null,workerCoverage:false,exitCode:null,error:null};
  let p=null,reader=null;
  try{
    p=spawn(exe,["--sample-block",identity.block,condition],{windowsHide:true,stdio:["ignore","pipe","pipe"]});
    const closed=new Promise(resolve=>p.once("close",(code)=>resolve(code)));
    let stderr="";p.stderr.on("data",d=>{if(stderr.length<1000)stderr+=String(d).slice(0,1000-stderr.length)});
    p.on("error",e=>{stderr=String(e.message).slice(0,1000)});
    reader=readline.createInterface({input:p.stdout,crlfDelay:Infinity});const iter=reader[Symbol.asyncIterator]();
    const line=async()=>{let timer;try{const r=await Promise.race([iter.next(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("sampler line timeout")),5000)})]);if(r.done)throw Error("sampler ended "+stderr);return JSON.parse(r.value)}finally{clearTimeout(timer)}};
    for(let k=0;k<4;k++)b.samples.push(await line());
    for(let j=1;j<=3;j++){
      const attempt={...identity,attempt:identity.block+"-"+j};
      let before=null,browser=null,after=null,evaluation=null,err=null;
      try{
        before=getNative(exe);
        browser=await evaluate(client,"("+browserFixture.toString()+")("+JSON.stringify(base.documentNonce)+","+JSON.stringify(attempt.attempt)+")");
        after=getNative(exe);evaluation=bounds(before,after,browser,attempt);
      }catch(e){err=String(e.message).slice(0,300);evaluation=unknown("BROWSER_OR_ANCHOR_ERROR")}
      const next=await line();const prev=b.samples[b.samples.length-1];b.samples.push(next);
      b.records.push({identity:attempt,condition,before,browser,after,evaluation,error:err,association:association(prev,next,evaluation,identity,condition)});
    }
    b.done=await line();b.workerCoverage=workerCovers(b,b.done);
    let timer;try{b.exitCode=await Promise.race([closed,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("sampler exit timeout")),2000)})])}finally{clearTimeout(timer)}
    if(b.exitCode!==0)b.error="native exit "+b.exitCode+" "+stderr;
  }catch(e){b.error=String(e.message).slice(0,500)}
  finally{if(reader)reader.close();if(p&&p.exitCode===null&&p.signalCode===null)p.kill()}
  return b;
}

async function lab(){
  if(!guard(process.env,process.platform,process.arch)||!FACTORS.includes(process.env.OBS_SAT_FACTOR))throw Error("BLOCKED_UNADMITTED_LAB");
  const lab=process.env.OBS_SAT_LAB_DIR;if(!lab||!process.env.RUNNER_TEMP||!path.resolve(lab).toLowerCase().startsWith(path.resolve(process.env.RUNNER_TEMP).toLowerCase()+path.sep))throw Error("lab path");
  const exe=path.join(lab,"ObsSatFactorLab.exe");
  const chrome=[process.env.ProgramFiles&&path.join(process.env.ProgramFiles,"Google","Chrome","Application","chrome.exe"),process.env["ProgramFiles(x86)"]&&path.join(process.env["ProgramFiles(x86)"],"Google","Chrome","Application","chrome.exe")].filter(Boolean).find(p=>fs.existsSync(p));
  if(!chrome)throw Error("Chrome not available in admitted runner");
  const profile=fs.mkdtempSync(path.join(lab,"chrome-disposable-")),documentNonce=crypto.randomBytes(16).toString("hex");
  const child=spawn(chrome,["--headless=new","--disable-gpu","--no-first-run","--no-default-browser-check","--disable-background-networking","--disable-component-update","--disable-sync","--disable-default-apps","--no-proxy-server","--remote-debugging-address=127.0.0.1","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{windowsHide:true,stdio:["ignore","ignore","ignore"]});
  let c=null,cleanup="NOT_ESTABLISHED";const blocks=[];let browserVersion=null,err=null;
  try{
    const port=await waitForPort(profile,child),v=await localJson(port,"/json/version");browserVersion=v.Browser;
    if(typeof browserVersion!=="string"||!browserVersion.includes("Chrome/"))throw Error("expected Chrome");
    const pages=(await localJson(port,"/json/list")).filter(x=>x.type==="page"&&x.url==="about:blank");if(pages.length!==1)throw Error("isolated blank target not unique");
    c=await socket(pages[0].webSocketDebuggerUrl,port);
    const base={commit:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,runAttempt:process.env.GITHUB_RUN_ATTEMPT,factor:FACTOR,documentNonce};
    for(let pair=1;pair<=P.pairs;pair++)for(let position=1;position<=2;position++){
      blocks.push(await collectBlock(exe,c,base,pair,position,ORDERS[pair-1][position-1]));await sleep(250);
    }
  }catch(e){err=String(e.message).slice(0,500)}
  finally{
    if(c)c.close();
    if(child.pid&&child.exitCode===null){try{execFileSync("taskkill.exe",["/PID",String(child.pid),"/T","/F"],{encoding:"utf8",timeout:5000,windowsHide:true});cleanup="OWN_CHROME_TREE_TERMINATED"}catch{cleanup="RUNNER_CLEANUP_REQUIRED"}}else cleanup="OWN_PROCESS_ALREADY_EXITED";
  }
  const stats=summary(blocks),pass=!err&&stats.pass&&cleanup==="OWN_CHROME_TREE_TERMINATED";
  return {schema:"obs-sat-c11c-contemporaneous-lab/v1",revision:"C11C",scope:SCOPE,commit:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,runAttempt:process.env.GITHUB_RUN_ATTEMPT,factor:FACTOR,browserVersion,policy:P,sourceProof:SOURCE_PROOF,order:ORDERS,blocksCount:blocks.length,...stats,result:pass?"LAB_CONTEMPORANEOUS_PASS":"LAB_CONTEMPORANEOUS_INCOMPLETE",clockBoundType:"CONDITIONAL_ON_PREREGISTERED_RESOLUTION_AND_DRIFT_BUDGETS_NOT_ABSOLUTE_CALIBRATION",stageSource:"REAL_CHROME_LOCAL_SYNTHETIC_DOM_FIXTURE",productClockVerification:"NOT_ESTABLISHED",causality:"NOT_ESTABLISHED",overheadAcceptance:"NOT_ESTABLISHED",cleanup,error:err,blocks};
}
if(process.argv.length!==3){console.error("invalid arguments");process.exitCode=64}
else if(process.argv[2]==="--self-test")process.exitCode=test();
else if(process.argv[2]==="--lab"){try{const out=await lab();console.log(JSON.stringify(out,null,2));process.exitCode=out.result==="LAB_CONTEMPORANEOUS_PASS"?0:2}catch(e){console.error(String(e.message));process.exitCode=1}}
else process.exitCode=64;