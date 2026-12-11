import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
const H=b=>createHash("sha256").update(b).digest("hex");
const target=path.resolve(process.argv[2]||"");
const apply=process.argv[3]==="--apply";
if(path.basename(target)!=="source-context.ove-c17.test.mjs")throw Error("C17 diagnostic file only");
const original=path.join(path.dirname(target),"source-context.test.mjs");
const raw=fs.readFileSync(target);
const pre="9a3d486ade928f7540dadc147188f913a529c885e16d2dafdc473219e086b059";
const canonical="ed1611f98d699682281d2b5d0fc987bd40eb8e91fc204d8f93d9138b5ee220f9";
if(H(raw)!==pre||H(fs.readFileSync(original))!==canonical)throw Error("pinned C17/TRA preimage mismatch");
let t=raw.toString("utf8");
const nl=t.includes("\r\n")?"\r\n":"\n";
const once=(a,b)=>{if(t.split(a).length!==2)throw Error("nonunique anchor: "+a.slice(0,80));t=t.replace(a,b);};
const declaration="const profileUrl=new URL(profilePath,fixtureUrl).href;"+nl+" let ctx;";
once(declaration,declaration.replace("let ctx;","let ctx,obsControl;"));
const page="const control=await ctx.newPage();";
once(page,page+" obsControl=control;");
const ready="!!chrome.storage?.local&&!!chrome.scripting?.executeScript,id,{timeout:15000});";
const setup=[
"   // OBS C05: read-only witness, synthetic fixture only; no product writes.",
"   try{await control.evaluate(async()=>{",
"     const project=s=>({present:!!s,fixtureCall:s?.callId==='tra-r37-fixture',anyCall:!!s?.callId,tabValid:Number.isSafeInteger(s?.callSourceTabId),startValid:typeof s?.callStartedAt==='string'&&Number.isFinite(Date.parse(s.callStartedAt)),pendingEnd:!!s?.pendingCallEnd,micMuted:s?.microphoneMuted===true,micOutputMuted:s?.microphoneOutputMuted===true,completed:Array.isArray(s?.completedCalls)?s.completedCalls.length:0,unfinished:Array.isArray(s?.unfinishedCalls)?s.unfinishedCalls.length:0});",
"     const ring=[];let seq=0;",
"     const push=(kind,before,after)=>{ring.push({seq:++seq,ms:Math.round(performance.now()),kind,before,after});if(ring.length>96)ring.shift();};",
"     const listener=(changes,area)=>{if(area==='local'&&changes.effectifState){const a=project(changes.effectifState.oldValue),b=project(changes.effectifState.newValue);if(JSON.stringify(a)!==JSON.stringify(b))push('change',a,b);}};",
"     chrome.storage.onChanged.addListener(listener);",
"     globalThis.__OBS_C05_SYNTH_WITNESS__={ring,project};",
"     push('baseline',null,project((await chrome.storage.local.get('effectifState')).effectifState));",
"   });}catch{console.log('OBS_C05_WITNESS_SETUP_UNAVAILABLE');}"
].join(nl);
once(ready,ready+nl+setup);
const terminal="}finally{try{await ctx?.close();}finally{fs.rmSync(profile,{recursive:true,force:true});}}";
const failure=[
"}catch(error){",
"   // Preserve the original failure. Emit only bounded flags, never raw state.",
"   try{",
"     const workerUrl=new URL(manifest.background.service_worker,'chrome-extension://'+id+'/').href;",
"     const workerPresent=!!ctx?.serviceWorkers().some(w=>w.url()===workerUrl);",
"     const witness=await obsControl?.evaluate(async()=>{const w=globalThis.__OBS_C05_SYNTH_WITNESS__;if(!w)return null;return {ring:w.ring.slice(-96),current:w.project((await chrome.storage.local.get('effectifState')).effectifState)};});",
"     console.log('OBS_C05_SYNTH_STATE_WITNESS='+JSON.stringify({workerPresent,witness:witness??null}));",
"   }catch{console.log('OBS_C05_SYNTH_STATE_WITNESS_UNAVAILABLE');}",
"   throw error;",
" }"+terminal.slice(1)
].join(nl);
once(terminal,failure);
const check=spawnSync(process.execPath,["--input-type=module","--check"],{input:t,encoding:"utf8",windowsHide:true});
if(check.status!==0)throw Error("generated syntax check: "+check.stderr);
if(apply){
 if(process.env.CI!=="true")throw Error("apply only in disposable CI checkout");
 if(H(fs.readFileSync(target))!==pre)throw Error("preimage changed");
 fs.writeFileSync(target,t);
 if(H(fs.readFileSync(target))!==H(t)||H(fs.readFileSync(original))!==canonical)throw Error("readback mismatch");
}
console.log(JSON.stringify({status:apply?"APPLIED_DIAGNOSTIC_COPY":"CHECK_ONLY",preimage:pre,postimage:H(t),canonicalUnchanged:H(fs.readFileSync(original))===canonical,syntax:"PASS",scope:"bounded read-only flags; no writer attribution; native not tested"}));
