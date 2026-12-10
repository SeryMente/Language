import fs from "node:fs";import path from "node:path";import {fileURLToPath} from "node:url";import {createHash} from "node:crypto";import {spawnSync} from "node:child_process";import assert from "node:assert/strict";
const here=path.dirname(fileURLToPath(import.meta.url)),repo=path.resolve(here,"../.."),product=path.join(repo,"product"),base="6b7d9f50b149dd92cd0b5b73eab538ddaf79ff4d",patch=path.join(repo,"frentes/signal-interpreter/tareas-externas/COOPERACION-1N-20261208/SPRINT-0.10.65/R04/AC-C09-R02/AC-SI65-R04-C09-R02.patch"),sha=b=>createHash("sha256").update(b).digest("hex"),read=p=>fs.readFileSync(path.join(product,p)),run=(cmd,args,cwd=product)=>spawnSync(cmd,args,{cwd,encoding:"utf8",timeout:120000,maxBuffer:8*1024*1024,env:{...process.env,GIT_TERMINAL_PROMPT:"0"}});
const git=(...args)=>{const x=run("git",["-c","core.autocrlf=false",...args]);if(x.status!==0)throw Error("git "+args.join(" ")+" "+x.stderr);return x.stdout.trim()};
const receipt={status:"FAIL",scope:"Minimal AC owner-published patch on exact .64, without OBS/OVE/TRA new work; diagnostic .64 label only, not a .65 package or production release.",base,patchSha256:sha(fs.readFileSync(patch)),suites:[],invariants:{},checks:[]};
const check=(label,v,detail)=>{receipt.checks.push({label,pass:!!v,detail});assert.ok(v,label)};
function suite(stage,name){const x=run("node",["tools/"+name]);const s={stage,name,exit:x.status,stdoutSha256:sha(x.stdout||""),stderrSha256:sha(x.stderr||""),tail:((x.stdout||"")+"\n"+(x.stderr||"")).slice(-4500)};receipt.suites.push(s);console.log("SUITE "+JSON.stringify(s));return x.status===0}
try{
 check("exact cooperation snapshot",run("git",["rev-parse","HEAD^"],repo).stdout.trim()==="b4c9beba7e2b45a064897d1cc08b5edec56c2cbf"&&run("git",["rev-parse","HEAD^^"],repo).stdout.trim()==="afdbada516d9ee73fc2cc7aa5565f9523027fe54");
 check("exact .64 base",git("rev-parse","HEAD")===base&&git("status","--porcelain")==="");
 check("AC patch pinned",receipt.patchSha256==="4d343e240e703a6e9f7a71b150e062bfa449086cf7ec6df7ad4492ee1da740a0");
 const inventory=()=>JSON.parse(read("payload-sha256.json")),before=inventory(),basePaths=before.files.map(e=>e.path);
 check("baseline payload exact",before.files.every(e=>sha(read(e.path))===e.sha256.toLowerCase()),basePaths.length);
 const expected=["extension/content.js","extension/presence-guard.js","payload-sha256.json","tools/autoanswer-latency-regression-test.mjs"].sort();
 const suites=["autoanswer-latency-regression-test.mjs","presence-guard-test.mjs","presence-connect-test.mjs","autoanswer-runtime-guard-test.mjs","autoanswer-profile-overlay-regression-test.mjs","overlay-activation-regression-test.mjs","overlay-global-toggle-regression-test.mjs","dashboard-navigation-test.mjs","transcription-disabled-regression-test.mjs","microphone-global-toggle-test.mjs","microphone-guard-test.mjs","tab-audio-preflight-test.mjs","verify-release-package.mjs"];
 // Baseline controls on the three most relevant original, unchanged acceptance surfaces.
 for(const name of ["autoanswer-latency-regression-test.mjs","presence-guard-test.mjs","verify-release-package.mjs"])suite("baseline",name);
 git("apply","--check",patch);git("apply",patch);
 const paths=git("diff","--name-only").split("\n").sort();check("only exact four owner paths changed",JSON.stringify(paths)===JSON.stringify(expected),paths);
 git("apply","--reverse","--check",patch);
 const after=inventory();check("same payload membership",JSON.stringify(after.files.map(e=>e.path))===JSON.stringify(basePaths));
 check("candidate all declared hashes exact",after.files.every(e=>sha(read(e.path))===e.sha256.toLowerCase()),after.files.length);
 const unchanged=before.files.filter(e=>!expected.includes(e.path));check("all non-AC payload bytes preserved",unchanged.every(e=>sha(read(e.path))===e.sha256.toLowerCase()),unchanged.length);
 check("actual AC source postimages",sha(read("extension/content.js"))==="f451148423fa8d54a112bb6cb6db510ea553113ee51c25a61e2d34b6441c48ad"&&sha(read("extension/presence-guard.js"))==="59fe6abd3c9160f45263020651d2d732df10472317a6b272b1abd097a0548e59");
 for(const p of ["extension/content.js","extension/presence-guard.js"]){let x=run("node",["--check",p]);check("syntax "+p,x.status===0)}
 git("add","-A");receipt.tree=git("write-tree");
 receipt.invariants={unchangedPayload:unchanged.length,payloadCount:after.files.length,manifestVersion:JSON.parse(read("manifest.json")).version,changed:paths,qualification:"all other packaged bytes preserved, no new version, no claim of acoustic equivalence"};
 console.log("MINIMAL_TREE "+JSON.stringify({tree:receipt.tree,...receipt.invariants}));
 for(const name of suites)suite("candidate",name);
 // No canonical check weakened. The exact C09 tests include timely fresh recovery,
 // late response prohibition, withdrawal, rearm, release refusal and repeated failure.
 const focal=receipt.suites.find(x=>x.stage==="candidate"&&x.name==="autoanswer-latency-regression-test.mjs");
 const decode=marker=>JSON.parse(focal.tail.split("\n").find(l=>l.startsWith(marker+"=")).slice(marker.length+1));
 const ac=decode("AC_R11_C09"),trace=decode("AC_R11_C09_TRACE");
 check("exact AC result JSON confirmed",focal.exit===0&&ac.status==="PASS"&&ac.count===22&&ac.rows.length===22&&trace.status==="PASS"&&trace.count===4&&trace.rows.length===4);
 const cases=ac.rows.filter(x=>Object.hasOwn(x,"clicks")),byMode=Object.fromEntries(cases.map(x=>[x.mode,x]));
 check("bounded safe recovery after lost validation reply",byMode["timeout-no-reply"]?.clicks===1&&byMode["timeout-no-reply"].auths===2&&byMode["timeout-no-reply"].mono===581);
 check("no unsafe acceptance",["late-valid","permanent","withdrawn","release-denied","rearm","late-release","repeat","scheduler-delayed"].every(m=>byMode[m]?.clicks===0)&&byMode.duplicate?.clicks===1);
 receipt.focal={ac,trace};
 check("source tree unchanged by tests",git("write-tree")===receipt.tree&&git("diff","--name-only")==="");
 const candidate=receipt.suites.filter(x=>x.stage==="candidate"),baseline=receipt.suites.filter(x=>x.stage==="baseline");
 receipt.status=candidate.every(s=>s.exit===0)&&baseline.every(s=>s.exit===0)?"PASS_MINIMAL_DIAGNOSTIC_ONLY":"FAIL_REGRESSION";
 console.log("OBS_MINIMAL "+JSON.stringify({status:receipt.status,tree:receipt.tree,checks:receipt.checks.length,baseline:baseline.filter(x=>x.exit===0).length+"/"+baseline.length,candidate:candidate.filter(x=>x.exit===0).length+"/"+candidate.length,invariants:receipt.invariants,focal:focal.tail}));if(receipt.status!=="PASS_MINIMAL_DIAGNOSTIC_ONLY")process.exitCode=1;
}catch(e){receipt.error=String(e.stack||e);console.error(receipt.error);console.log("OBS_MINIMAL "+JSON.stringify({status:"FAIL",tree:receipt.tree,checks:receipt.checks,failed:receipt.suites.filter(x=>x.exit!==0).map(s=>({stage:s.stage,name:s.name,tail:s.tail})),error:receipt.error}));process.exitCode=1}
finally{fs.writeFileSync(path.join(here,"RESULT-MINIMAL.json"),JSON.stringify(receipt,null,2)+"\n")}
