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
 eq(call("git",["rev-parse","HEAD^"],repo).stdout.trim(),"323c26d3d718a5b6fe3ea123817957e063e3f83d","diagnostic parent"); eq(call("git",["rev-parse","HEAD^^"],repo).stdout.trim(),receipt.snapshot,"original source snapshot");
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
 // Diagnose the two failed checks without changing canonical tests or accepting the package.
 const inventoryPath=path.join(product,"payload-sha256.json"),original=file(inventoryPath),inv=JSON.parse(original);
 const drift=inv.files.filter(e=>sha(file(path.join(product,e.path)))!==e.sha256.toLowerCase()).map(e=>({path:e.path,expected:e.sha256.toLowerCase(),actual:sha(file(path.join(product,e.path)))}));
 if(!drift.length)throw Error("expected original inventory drift");
 const declared=new Set(inv.files.map(e=>e.path));
 const extra=git("diff","--cached","--diff-filter=A","--name-only",receipt.base).split("\n").filter(x=>x.startsWith("extension/")&&!declared.has(x));
 const draft={...inv,files:[...inv.files.map(e=>({...e,sha256:sha(file(path.join(product,e.path))).toUpperCase()})),...extra.map(p=>({path:p,sha256:sha(file(path.join(product,p))).toUpperCase()}))]};
 receipt.inventory={oldCount:inv.files.length,stale:drift.map(x=>x.path),newExtensionPaths:extra.length,diagnosticCount:draft.files.length,sha256:sha(JSON.stringify(draft,null,2)+"\n"),qualification:"provisional regenerated inventory only; not a final package, version, release or canonical modification"};
 console.log("INVENTORY_DRIFT "+JSON.stringify(receipt.inventory));
 try{fs.writeFileSync(inventoryPath,JSON.stringify(draft,null,2)+"\n");
 run("unchanged overlay toggle test with diagnostic inventory",["tools/overlay-global-toggle-regression-test.mjs"]);
 // Preserve the legacy package failure as separate evidence. Never count it as a success.
 run("unchanged legacy release validator with diagnostic inventory",["tools/verify-release-package.mjs"]);
 }finally{fs.writeFileSync(inventoryPath,original)}
 eq(sha(file(inventoryPath)),sha(original),"original inventory restored");
 const dashboardPath=path.join(product,"tools/dashboard-navigation-test.mjs"),dashboard=file(dashboardPath).toString();
 const old='assert.ok(popup.includes("Desactivada temporalmente"), "transcription must be explicitly disabled");';
 if(dashboard.split(old).length!==2)throw Error("dashboard expectation pin");
 const variant=dashboard.replace(old,[
 'assert.equal(popup.includes("Desactivada temporalmente"),false,"diagnostic: preserve known legacy label mismatch");',
 'assert.ok(popup.includes("Estado de sesión en Overlays"),"presentation label points to session state");',
 'assert.ok(html.includes("La presentación no concede autorización de captura."),"presentation explicitly does not grant capture");',
 'console.log("LEGACY_DASHBOARD_EXPECTATION_FAIL_PRESERVED");'
 ].join("\n")).replace('console.log("DASHBOARD_NAVIGATION_TEST=PASS");','console.log("DASHBOARD_OTHER_ASSERTIONS_AND_NEW_LABEL_DIAGNOSTIC=PASS");').replace('transcription disabled, keyboard/ARIA','legacy label mismatch preserved, keyboard/ARIA');
 const diag=path.join(product,"tools/diagnostic-dashboard-c13-r02.mjs");if(fs.existsSync(diag))throw Error("existing diagnostic");fs.writeFileSync(diag,variant);
 try{run("dashboard differential assertions only",["tools/diagnostic-dashboard-c13-r02.mjs"])}finally{fs.unlinkSync(diag)}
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
 const {pathToFileURL}=await import("node:url"),{chromium}=await import(pathToFileURL(path.join(process.env.RUNNER_TEMP,"obs-c13-deps/node_modules/playwright/index.mjs")).href);
 const result=call("node",[driver,chromium.executablePath(),temp],product);
 const br=path.join(temp,"RESULTADO-CHROMIUM-C09.json");
 const o=fs.existsSync(br)?JSON.parse(file(br)):null;receipt.browser={exit:result.status,checks:o?.tests??0,passed:o?.results?.filter(x=>x.pass).length??0,status:o?.status??"NO_RECEIPT",error:o?.error?.slice(0,1500)??result.stderr.slice(-1500),qualification:"exact C09 owner browser fixture, synthetic controller and authority; not actual platform/media/capture"};
 console.log("BROWSER_C13 "+JSON.stringify(receipt.browser));
 }finally{fs.rmSync(temp,{recursive:true,force:true})}
 eq(git("write-tree"),receipt.tree,"original staged composition");
 eq(git("diff","--name-only"),"","tracked files restored");
 const good=receipt.suiteResults.find(s=>s.name==="unchanged overlay toggle test with diagnostic inventory")?.exit===0;
 const dash=receipt.suiteResults.find(s=>s.name==="dashboard differential assertions only")?.exit===0;
 receipt.status=good&&dash?"DIAGNOSTIC_SEPARATION_PASS_NO_GO":"DIAGNOSTIC_REMAINS_OPEN";
 console.log("OBS_C13_R02 "+JSON.stringify({status:receipt.status,overlayWithDraftInventory:good,dashboardDifferential:dash,canonicalC13:"FAIL (preserved)",browser:receipt.browser,tree:receipt.tree}));if(!good||!dash||receipt.browser.status!=="PASS")process.exitCode=1;

}catch(e){receipt.error=String(e.stack||e);console.error(receipt.error);process.exitCode=1}finally{fs.writeFileSync(path.join(here,"RESULT-C13-R02.json"),JSON.stringify(receipt,null,2)+"\n")}
