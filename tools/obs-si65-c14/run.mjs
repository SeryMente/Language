import fs from "node:fs";import path from "node:path";import {createHash} from "node:crypto";import {spawnSync} from "node:child_process";import {fileURLToPath} from "node:url";
const here=path.dirname(fileURLToPath(import.meta.url)),repo=path.resolve(here,"../.."),product=path.join(repo,"product"),root=path.join(repo,"frentes/signal-interpreter/tareas-externas/COOPERACION-1N-20261208/SPRINT-0.10.65/R04");
const sha=x=>createHash("sha256").update(x).digest("hex"),file=p=>fs.readFileSync(p),eq=(a,b,m)=>{if(a!==b)throw Error(m+" expected "+b+" got "+a)};
const call=(cmd,args,cwd=product)=>{const r=spawnSync(cmd,args,{cwd,encoding:"utf8",timeout:120000,maxBuffer:8*1024*1024,env:{...process.env,GIT_TERMINAL_PROMPT:"0"}});return {status:r.status,stdout:r.stdout||"",stderr:r.stderr||"",error:r.error?.message||null}};
const git=(...args)=>{const r=call("git",["-c","core.autocrlf=false",...args]);if(r.status!==0)throw Error("git "+args.join(" ")+" "+r.stderr.slice(0,3500));return r.stdout.trim()};
const pins=[["OBS-C02/OBS-SI65-R04-C02.patch","e8bc7c6689c7a6acdff29667a61882469fcba51ec2680c1844e4a655724e7d62"],["AC-C09-R02/AC-SI65-R04-C09-R02.patch","4d343e240e703a6e9f7a71b150e062bfa449086cf7ec6df7ad4492ee1da740a0"],["OBS-C10/OBS-SI65-R04-C10-SUPLEMENTO.patch","562351be44a2b07ed0a37631c8495f46f8a3aa4d8d44caf0c09b5ad48165cf67"],["OVE-C07-C08/OVE-SI65-R04-C07-ACUMULATIVO.patch","cbf07584f93271e3b0d7d0696cb5829a8866b3b4fb961d271fd214f6dede2a15"],["OVE-C07-C08/OVE-SI65-R04-C08-MONTAJE-WORKER-SUPLEMENTO.patch","2e435c5b8c2ce76e7f351e6112403ee4b6a5fd7d1f0569c6b696caa9463b515c"],["OVE-C09/OVE-SI65-R04-C09-MONTAJE-DOCUMENTO-FINAL.patch","07ab5434890bb1f0f2fd74bb858b9e755ece0f4a1786b01fef7d2602264e9f66"],["OBS-C11/OBS-SI65-R04-C11-SUPLEMENTO-R02.patch","4fd85e5b393930d375bbf709f46f603c26f2b390eff4b79989556008e3be8fc2"],["OBS-C12-R02/OBS-SI65-R04-C12-R02-SUPLEMENTO.patch","026691afc617abb907aafa7ca1f3eb58e06599a4a3cdf045ed240afcb6e0d857"]];
const receipt={status:"FAIL",qualification:"Isolated cloud recomposition of deposited remote cuts only; no final common freeze, installation, grant, audio or Drive acceptance.",sprint:"SI65 R04",snapshot:"719e3aca3b7f24a6c6f34ba8f7afa9093a100784",base:"6b7d9f50b149dd92cd0b5b73eab538ddaf79ff4d",tra:"a87f1f6fb30a2972f0c0ca1b393fb7b26c5201d6",patches:[],suiteResults:[],audit:{}};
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

 eq(receipt.tree,"dacfde8ee6f88baf2339e0b4dab01f2c96592e01","exact prior composition");
 // Actual C09 source and existing regression fixture. New observational test
 // is independent and cannot change the production files or canonical suite.
 const existing=path.join(product,"tools/autoanswer-latency-regression-test.mjs"),src=file(existing).toString();
 const mark="/* AC R11 C09: incident 09:31, typed proof and bounded fresh recovery. */";
 const start=src.indexOf(mark),end=src.indexOf("/* C09-R02 independent worker journal",start);
 if(start<0||end<start)throw Error("AC fixture anchors");
 const block=src.slice(start,end),headCode=src.slice(0,src.indexOf("let cases=[];"));
 if(!headCode.includes("const H=")||!headCode.includes("const C="))throw Error("owner harness anchors");
 const oldHarness="const H=(await load(s.slice(0,s.indexOf('const h=harness();'))+'\\nexport {harness};')).harness;";
 const newHarness="const H=(await load(s.slice(0,s.indexOf('const h=harness();')).replace('const ctx={chrome,crypto,Date:','const ctx={chrome,crypto,performance:globalThis.performance,Date:')+'\\nexport {harness};')).harness;";
 if(headCode.split(oldHarness).length!==2)throw Error("guard harness exact anchor");
 let body=block;
 const anchor="let auths=0,validates=0,releases=0,firstResponse,releaseArgs=[],requestIds=[];";
 if(body.split(anchor).length!==2)throw Error("request capture anchor");
 body=body.replace(anchor,anchor+"const requestBindings=[];");
 const requestAnchor="auths++;requestIds.push(m.requestId);const x=";
 if(body.split(requestAnchor).length!==2)throw Error("authorize capture anchor");
 body=body.replace(requestAnchor,"auths++;requestIds.push(m.requestId);requestBindings.push({requestId:m.requestId,attemptId:m.attemptId});const x=");
 const terminal="return {mode,clicks,auths,validates,releases,mono,late:h.ctx.runtimeMarker.acLateRpcTrace?.length||0};";
 if(body.split(terminal).length!==2)throw Error("result anchor");
 body=body.replace(terminal,"await observeCase({mode,h,g,requestBindings,auths,validates,releases,clicks});\n"+terminal);
 // Preserve each of the owner's original guard and client assertions.
 const helper=file(path.join(here,"evidence-probe.mjs")).toString();
 const script=headCode.replace(oldHarness,newHarness)+"\n"+helper+"\n"+body+"\nawait finishEvidence();\n";
 const scratch=path.join(product,"tools/obs-c14-fixture-derived.mjs");
 if(fs.existsSync(scratch))throw Error("scratch collision");
 fs.writeFileSync(scratch,script);
 try{
 const r=call("node",[scratch]);const lines=r.stdout.split("\n"),m=lines.find(x=>x.startsWith("OBS_C14_EVIDENCE="));
 receipt.evidence=m?JSON.parse(m.slice("OBS_C14_EVIDENCE=".length)):null;
 receipt.fixture={sourceBlob:git("hash-object",existing),ownerBlockSha256:sha(block),derivedSha256:sha(script),exit:r.status,stderr:r.stderr.slice(-2500)};
 console.log(r.stdout.split("\n").filter(x=>x.startsWith("OBS_C14_")||x.startsWith("AC_R11_C09=")).join("\n"));if(r.stderr)console.error(r.stderr.slice(-3000));
 if(r.status!==0||receipt.evidence?.status!=="PASS"||receipt.evidence?.ownerCases!==11)throw Error("C14 evidence checks did not pass");
 }finally{fs.unlinkSync(scratch)}
 eq(git("diff","--name-only"),"","tracked source remains exact");eq(git("write-tree"),receipt.tree,"unchanged composed tree");
 receipt.status="PASS_OWNER_HOOKS_DIAGNOSTIC_ONLY";console.log("OBS_C14 "+JSON.stringify({status:receipt.status,tree:receipt.tree,evidence:receipt.evidence,fixture:receipt.fixture}));

}catch(e){receipt.error=String(e.stack||e);console.error(receipt.error);process.exitCode=1}finally{fs.writeFileSync(path.join(here,"RESULT-C14.json"),JSON.stringify(receipt,null,2)+"\n")}
