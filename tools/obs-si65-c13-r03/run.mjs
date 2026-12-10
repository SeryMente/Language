import fs from "node:fs";import path from "node:path";import {createHash} from "node:crypto";import {spawnSync} from "node:child_process";import {fileURLToPath} from "node:url";
const here=path.dirname(fileURLToPath(import.meta.url)),repo=path.resolve(here,"../.."),product=path.join(repo,"product"),root=path.join(repo,"frentes/signal-interpreter/tareas-externas/COOPERACION-1N-20261208/SPRINT-0.10.65/R04");
const sha=x=>createHash("sha256").update(x).digest("hex"),file=p=>fs.readFileSync(p),eq=(a,b,m)=>{if(a!==b)throw Error(m+" expected "+b+" got "+a)};
const call=(cmd,args,cwd=product)=>{const r=spawnSync(cmd,args,{cwd,encoding:"utf8",timeout:120000,maxBuffer:8*1024*1024,env:{...process.env,GIT_TERMINAL_PROMPT:"0"}});return {status:r.status,stdout:r.stdout||"",stderr:r.stderr||"",error:r.error?.message||null}};
const git=(...args)=>{const r=call("git",["-c","core.autocrlf=false",...args]);if(r.status!==0)throw Error("git "+args.join(" ")+" "+r.stderr.slice(0,3500));return r.stdout.trim()};
const pins=[["OBS-C02/OBS-SI65-R04-C02.patch","e8bc7c6689c7a6acdff29667a61882469fcba51ec2680c1844e4a655724e7d62"],["AC-C09-R02/AC-SI65-R04-C09-R02.patch","4d343e240e703a6e9f7a71b150e062bfa449086cf7ec6df7ad4492ee1da740a0"],["OBS-C10/OBS-SI65-R04-C10-SUPLEMENTO.patch","562351be44a2b07ed0a37631c8495f46f8a3aa4d8d44caf0c09b5ad48165cf67"],["OVE-C07-C08/OVE-SI65-R04-C07-ACUMULATIVO.patch","cbf07584f93271e3b0d7d0696cb5829a8866b3b4fb961d271fd214f6dede2a15"],["OVE-C07-C08/OVE-SI65-R04-C08-MONTAJE-WORKER-SUPLEMENTO.patch","2e435c5b8c2ce76e7f351e6112403ee4b6a5fd7d1f0569c6b696caa9463b515c"],["OVE-C09/OVE-SI65-R04-C09-MONTAJE-DOCUMENTO-FINAL.patch","07ab5434890bb1f0f2fd74bb858b9e755ece0f4a1786b01fef7d2602264e9f66"],["OBS-C11/OBS-SI65-R04-C11-SUPLEMENTO-R02.patch","4fd85e5b393930d375bbf709f46f603c26f2b390eff4b79989556008e3be8fc2"],["OBS-C12-R02/OBS-SI65-R04-C12-R02-SUPLEMENTO.patch","026691afc617abb907aafa7ca1f3eb58e06599a4a3cdf045ed240afcb6e0d857"]];
const receipt={status:"FAIL",qualification:"Isolated cloud recomposition of deposited remote cuts only; no final common freeze, installation, grant, audio or Drive acceptance.",sprint:"SI65 R04",snapshot:"90e1770fabdfde4ed87703b4e30a49d71b1b5bff",base:"6b7d9f50b149dd92cd0b5b73eab538ddaf79ff4d",tra:"a87f1f6fb30a2972f0c0ca1b393fb7b26c5201d6",patches:[],suiteResults:[],audit:{}};
const source=(rel,dest,blob,hash)=>{const b=file(path.join(root,rel));eq(createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex"),blob,"source blob "+rel);eq(sha(b),hash,"source digest "+rel);const d=path.join(product,dest);if(fs.existsSync(d))throw Error("destination already exists "+dest);fs.mkdirSync(path.dirname(d),{recursive:true});fs.writeFileSync(d,b)};
const stage=()=>git("add","-A");
const apply=(i,merge=false)=>{const [name,h]=pins[i],f=path.join(root,name);eq(sha(file(f)),h,"patch pin "+name);if(merge){git("apply","--3way","--index",f)}else{git("apply","--check",f);git("apply",f)}stage();receipt.patches.push({name,sha256:h,mode:merge?"exact git three-way":"exact check/apply",tree:git("write-tree")});console.log("PATCH "+JSON.stringify(receipt.patches.at(-1)))};
const check=(rel,h)=>eq(sha(file(path.join(product,rel))),h,rel);
function run(name,args){let r=call("node",args);let s={name,argv:args,exit:r.status,error:r.error,stdoutSha256:sha(r.stdout),stderrSha256:sha(r.stderr),tail:(r.stdout+"\n"+r.stderr).slice(-2400)};receipt.suiteResults.push(s);console.log("SUITE "+JSON.stringify(s));return r.status===0}
try{
 eq(call("git",["rev-parse","HEAD^"],repo).stdout.trim(),"c037d2cc8f976c207279b9c74902fab32280977f","diagnostic parent"); eq(call("git",["rev-parse","HEAD^^^"],repo).stdout.trim(),receipt.snapshot,"original source snapshot");
 eq(git("rev-parse","HEAD"),receipt.tra,"TRA C11");
 eq(git("merge-base",receipt.base,receipt.tra),receipt.base,"base ancestor");
 eq(git("diff","--name-only",receipt.base,receipt.tra).split("\n").length,19,"TRA paths");
 eq(git("status","--porcelain"),"","clean checkout");
 apply(0);apply(1,true);
 // OVE C09 exact preimage from its deposited composition receipt.
 check("extension/content.js","4b25649827e999000c9b1b348b34dae9bd59f2185a43c6f7b45d7705e80020c5");
 apply(2);
 source("OBS-C06/attempt-evidence.mjs","extension/obs-attempt-evidence.mjs","ccf4f8d5ac17ebd6503df5a15a12bd06e392c380","c08d2b027024292837f2ac6177982c64cd9c32808d5afe2d66dbc45507267a11");
 source("OBS-C06/owner-signals.mjs","extension/owner-signals.mjs","27d1de892d58797a7f6ede22cf413b8d1cb41d8e","65de02919d5b2b89ba738db6eea9cfdca8a90a381d92cedcc04f7b758e609b0b");
 stage();apply(3);apply(4);apply(5);apply(6);apply(7);
 check("extension/obs-rpc-runtime.js","d4413e5e1593b0333fc2204fa17aa2c1119636ce73b8ca579ba30e0f02132d6e");
 check("extension/observability-relay.js","b9c6176c10f6be1855f6251568f7d5d0e4640740a22719c3ec7a16af2e8588b7");
 eq(git("ls-files","-u"),"","no unresolved conflicts");
 receipt.tree=git("write-tree");receipt.changed=git("diff","--cached","--name-only",receipt.base).split("\n");receipt.audit.guard=sha(file(path.join(product,"extension/presence-guard.js")));receipt.audit.runtime=sha(file(path.join(product,"extension/obs-rpc-runtime.js")));
 console.log("COMPOSED "+JSON.stringify({tree:receipt.tree,paths:receipt.changed.length,patches:receipt.patches.length,guard:receipt.audit.guard,runtime:receipt.audit.runtime}));

 eq(receipt.tree,"dacfde8ee6f88baf2339e0b4dab01f2c96592e01","exact C13 tree");
 // Independent exact C09 browser fixture on this composed tree, no real portal, microphone or provider.
 const temp=fs.mkdtempSync(path.join(process.env.RUNNER_TEMP,"ove-c13-fixture-")),fixture=path.join(temp,"FIXTURE-EXTENSION");
 fs.mkdirSync(fixture);const C=path.join(root,"OVE-C09");
 const originalSources=JSON.parse(file(path.join(C,"RECIBO-C09-COMPOSICION.json"))).files,changes=JSON.parse(file(path.join(C,"RESULTADO-C09-MONTAJE-FINAL.json"))).changed;
 function copy(n){const b=file(path.join(product,n)),expected=changes[n]?.after??originalSources[n];if(!expected)throw Error("unbound fixture file "+n);eq(sha(b),expected,"fixture pin "+n);let d=path.join(fixture,n);fs.mkdirSync(path.dirname(d),{recursive:true});fs.writeFileSync(d,b)}
 try{
 for(const n of [...new Set([...Object.keys(originalSources),...Object.keys(changes)])].filter(n=>n.startsWith("extension/ove-ui/")))copy(n);
 for(const n of ["extension/ove-worker-runtime.js","extension/tra-opi/session-view-owner.mjs","extension/tra-opi/view-wire.mjs","extension/tra-opi/semantic-renderer.mjs","extension/obs-attempt-evidence.mjs","extension/owner-signals.mjs","extension/ui/dashboard-navigation.js","extension/ui/ove-dashboard-entry.mjs","extension/ui/popup.css"])copy(n);
 for(const [n,d,h] of [["FIXTURE-WORKER.js","worker.js","7c6895da3d7cc23a4b0b989b4a746e6dca728d625c233195ec40099772f6c4ba"],["FIXTURE-SOURCE.mjs","test.mjs","ad0d13250d1ac8f6ae0c0a72134db88600eb4b020954483202e25dcd8f4bfbf2"]]){const b=file(path.join(C,n));eq(sha(b),h,n);fs.writeFileSync(path.join(fixture,d),b)}
 fs.writeFileSync(path.join(fixture,"manifest.json"),JSON.stringify({manifest_version:3,name:"OVE isolated C13 replay",version:"1.0.0",permissions:["tabs"],background:{service_worker:"worker.js"}},null,2));
 fs.writeFileSync(path.join(fixture,"test.html"),'<!doctype html><meta charset="utf-8"><style>body{font:14px system-ui}#earnings{position:fixed;left:20px;top:20px;width:300px;background:#eee;padding:8px}#native{position:fixed;right:20px;top:70px;width:270px;height:340px;background:#ddd}button{padding:6px;margin:2px}</style><div id="earnings"><div class="card"><strong>Ingresos sintéticos</strong></div></div><div id="native"><button>Dial pad sintético</button></div><script type="module" src="test.mjs"></script>');
 const rawPopup=file(path.join(product,"extension/ui/popup.html"));eq(sha(rawPopup),changes["extension/ui/popup.html"].after,"fixture popup");
 const html=rawPopup.toString().replace(/<script\b[^>]*src="([^"]+)"[^>]*>\s*<\/script>/g,(all,src)=>["dashboard-navigation.js","ove-dashboard-entry.mjs"].includes(src)?all:"");
 fs.writeFileSync(path.join(fixture,"extension/ui/popup.html"),html);
 const driver=path.join(C,"PROBAR-CHROMIUM-C09.mjs");eq(sha(file(driver)),"0cb660d0a6e6424bec7d866d3ccd85dd09d4b942664293490582e610ecca585b","browser driver");

 // Retain the exact owner scenario body. Only replace the raw DevTools process
 // startup/transport with the supported Playwright persistent-context interface.
 const old=file(driver).toString(),begin=old.indexOf(' const {targetId:src}=await send('),end=old.indexOf('}catch(e){error=String(e.stack||e);',begin);
 if(begin<0||end<begin)throw Error("owner scenario body anchors");
 const body=old.slice(begin,end);
 const {pathToFileURL}=await import("node:url");
 const pw=pathToFileURL(path.join(process.env.RUNNER_TEMP,"obs-c13-deps/node_modules/playwright/index.mjs")).href;
 const header=[
 'import fs from "node:fs";import path from "node:path";import {generateKeyPairSync,createHash} from "node:crypto";',
 'import {chromium} from '+JSON.stringify(pw)+';',
 'const root=process.argv[2],fixture=path.join(root,"FIXTURE-EXTENSION"),profile=path.join(root,"PERFIL-CHROMIUM-EFIMERO");',
 'if(fs.existsSync(profile))throw Error("existing fixture profile");',
 'const mf=path.join(fixture,"manifest.json"),manifest=JSON.parse(fs.readFileSync(mf));',
 'const {publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});manifest.key=publicKey.export({type:"spki",format:"der"}).toString("base64");fs.writeFileSync(mf,JSON.stringify(manifest,null,2));',
 'const id=createHash("sha256").update(Buffer.from(manifest.key,"base64")).digest("hex").slice(0,32).replace(/./g,c=>"abcdefghijklmnop"[parseInt(c,16)]);',
 'const base="chrome-extension://"+id+"/",viewPrefix=base+"extension/ove-ui/transcript-tab.html#";',
 'const delay=ms=>new Promise(r=>setTimeout(r,ms));',
 'async function until(fn,ms=7000){const end=Date.now()+ms;while(Date.now()<end){const q=await fn();if(q)return q;await delay(80)}throw Error("timeout")}',
 'let ctx,results=[],workerResults=[],status="FAIL",error=null;const targets=new Map();',
 'async function getPage(p){if(p.isClosed())return null;for(const [id,v] of targets)if(v.page===p)return v;const cdp=await ctx.newCDPSession(p),info=(await cdp.send("Target.getTargetInfo")).targetInfo,v={page:p,cdp,id:info.targetId};targets.set(v.id,v);return v}',
 'async function scan(){const found=[];for(const p of ctx.pages()){try{const v=await getPage(p);if(v&&!v.page.isClosed())found.push({targetId:v.id,type:"page",url:p.url()})}catch{}}return found}',
 'async function send(method,params={},sessionId){if(method==="Target.createTarget"){const p=await ctx.newPage();await p.goto(params.url,{waitUntil:"domcontentloaded",timeout:20000});const v=await getPage(p);return {targetId:v.id}}if(method==="Target.attachToTarget"){await scan();const v=targets.get(params.targetId);if(!v||v.page.isClosed())throw Error("target unavailable");return {sessionId:v.id}}if(method==="Target.activateTarget"){const v=targets.get(params.targetId);if(!v||v.page.isClosed())throw Error("target unavailable");await v.page.bringToFront();return {}}if(method==="Target.getTargets")return {targetInfos:await scan()};const v=targets.get(sessionId);if(!v||v.page.isClosed())throw Error("target unavailable "+method);return v.cdp.send(method,params)}',
 'async function evaluate(s,expression){const r=await send("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true},s);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||"evaluation exception");return r.result?.value}',
 "async function click(s,selector){const q=await evaluate(s,\"(()=>{const e=document.querySelector(\"+JSON.stringify(selector)+\");if(!e||e.disabled)throw Error('button unavailable');const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()\");await send(\"Input.dispatchMouseEvent\",{type:\"mousePressed\",x:q.x,y:q.y,button:\"left\",buttons:1,clickCount:1},s);await send(\"Input.dispatchMouseEvent\",{type:\"mouseReleased\",x:q.x,y:q.y,button:\"left\",buttons:0,clickCount:1},s)}",
 'function test(name,pass){results.push({name,pass:!!pass});if(!pass)throw Error(name)}',
 'try{ctx=await chromium.launchPersistentContext(profile,{channel:"chromium",headless:true,viewport:{width:1200,height:800},args:["--disable-gpu","--no-first-run","--no-default-browser-check","--disable-sync","--disable-background-networking","--disable-component-update","--mute-audio","--host-resolver-rules=MAP * ~NOTFOUND","--disable-extensions-except="+fixture,"--load-extension="+fixture]});await ctx.route(/^https?:\\/\\//,r=>r.abort());'
 ].join("\n")+"\n";
 const tail=[
 '}catch(e){error=String(e.stack||e)}finally{if(ctx)try{await ctx.close()}catch(e){status="FAIL";error=(error||"")+" cleanup "+String(e)} }',
 'const report={status,tests:results.length,results,workerResults,error,qualification:"Exact owner C09 scenario body, supported Playwright native Chromium CDP adapter, synthetic controller/authority; no actual platform, media or provider."};fs.writeFileSync(path.join(root,"RESULTADO-CHROMIUM-C09.json"),JSON.stringify(report,null,2));console.log(JSON.stringify(report));if(status!=="PASS")process.exitCode=1;'
 ].join("\n");
 const driverAdapted=path.join(temp,"drive-playwright.mjs");
 fs.writeFileSync(driverAdapted,header+body+"\n"+tail);
 receipt.scenarioBodySha256=sha(body);receipt.adaptedDriverSha256=sha(file(driverAdapted));
 const result=call("node",[driverAdapted,temp],product);
 const br=path.join(temp,"RESULTADO-CHROMIUM-C09.json");
 const o=fs.existsSync(br)?JSON.parse(file(br)):null;receipt.browser={exit:result.status,checks:o?.tests??0,passed:o?.results?.filter(x=>x.pass).length??0,status:o?.status??"NO_RECEIPT",error:o?.error?.slice(0,1500)??result.stderr.slice(-1500),qualification:"exact C09 owner browser fixture, synthetic controller and authority; not actual platform/media/capture"};
 console.log("BROWSER_C13 "+JSON.stringify(receipt.browser));
 }finally{fs.rmSync(temp,{recursive:true,force:true})}
 eq(git("write-tree"),receipt.tree,"original staged composition");
 eq(git("diff","--name-only"),"","tracked files restored");
 receipt.status=receipt.browser.status==="PASS"&&receipt.browser.checks===21&&receipt.browser.passed===21?"PASS_BROWSER_REPLAY_ONLY":"FAIL_BROWSER_REPLAY";
 console.log("OBS_C13_R03 "+JSON.stringify({status:receipt.status,tree:receipt.tree,browser:receipt.browser,scenarioBodySha256:receipt.scenarioBodySha256,adaptedDriverSha256:receipt.adaptedDriverSha256,canonicalC13:"FAIL preserved"}));if(receipt.status!=="PASS_BROWSER_REPLAY_ONLY")process.exitCode=1;

}catch(e){receipt.error=String(e.stack||e);console.error(receipt.error);process.exitCode=1}finally{fs.writeFileSync(path.join(here,"RESULT-C13-R03.json"),JSON.stringify(receipt,null,2)+"\n")}
