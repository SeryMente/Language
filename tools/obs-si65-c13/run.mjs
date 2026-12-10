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
 eq(call("git",["rev-parse","HEAD^"],repo).stdout.trim(),receipt.snapshot,"source snapshot");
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
 // No package creation or actual platform interaction. Preserve all original suites.
 const suites=["autoanswer-latency-regression-test.mjs","presence-guard-test.mjs","presence-connect-test.mjs","autoanswer-runtime-guard-test.mjs","overlay-activation-regression-test.mjs","transcription-disabled-regression-test.mjs","ove-r04-unit.mjs","ove-r04-view-unit.mjs","dashboard-navigation-test.mjs","microphone-global-toggle-test.mjs","microphone-guard-test.mjs","overlay-global-toggle-regression-test.mjs","tab-audio-preflight-test.mjs"];
 for(const s of suites)run(s,["tools/"+s]);
 const tra=["live-broker.test.mjs","live-controller.test.mjs","relay-admission.test.mjs","session-view-owner.test.mjs","source-context.test.mjs","grant-request.test.mjs","popup-grant-handoff.test.mjs"];
 run("TRA exact 7 suites",["--test",...tra.map(n=>"tools/tra-opi/"+n)]);
 for(const [r,d,b] of [["OBS-C10/fixture-indexed-metadata.mjs","tools/fixture-indexed-metadata.mjs","7c1e30f31d371d36abff7078f3fa0b09d34dbd89a655aafb09fe22156d2a217b"],["OBS-C11/obs-rpc-drive-c11-r02-test.mjs","tools/obs-rpc-drive-c11-r02-test.mjs",null]]){
 const f=path.join(root,r),data=file(f);if(b)eq(sha(data),b,"fixture");else eq(createHash("sha1").update("blob "+data.length+"\0").update(data).digest("hex"),"dcfd4ed929bf18586656e11a40ab5f2ba91739fd","relay suite");
 const dest=path.join(product,d);if(fs.existsSync(dest))throw Error("test destination exists");fs.writeFileSync(dest,data)}
 run("OBS relay exact mock",["tools/obs-rpc-drive-c11-r02-test.mjs"]);
 const manifest=JSON.parse(file(path.join(product,"manifest.json")));
 const bg=file(path.join(product,"extension/background.js")).toString(),ct=file(path.join(product,"extension/content.js")).toString();
 receipt.audit.mount={manifestLoadsRuntime:manifest.content_scripts?.some(s=>s.js?.includes("extension/obs-rpc-runtime.js"))??false,workerMentionsRuntime:bg.includes("obs-rpc-runtime.js"),contentMentionsRuntime:ct.includes("SignalObsRpcRuntime"),version:manifest.version,qualification:"Static evidence only; no authority/ACK/genesis claimed."};
 receipt.status=receipt.suiteResults.every(s=>s.exit===0)?"PASS_ISOLATED_REMOTE_CUT":"FAIL_SUITE";console.log("OBS_C13 "+JSON.stringify({status:receipt.status,passed:receipt.suiteResults.filter(s=>s.exit===0).length,total:receipt.suiteResults.length,tree:receipt.tree,mount:receipt.audit.mount}));if(receipt.status==="FAIL_SUITE")process.exitCode=1;
}catch(e){receipt.error=String(e.stack||e);console.error(receipt.error);process.exitCode=1}finally{fs.writeFileSync(path.join(here,"RESULT-C13.json"),JSON.stringify(receipt,null,2)+"\n")}
