import fs from "node:fs";import path from "node:path";import {fileURLToPath} from "node:url";import {createHash} from "node:crypto";import {execFileSync,spawnSync} from "node:child_process";
const here=path.dirname(fileURLToPath(import.meta.url)),repo=path.resolve(here,"../.."),product=path.join(repo,"product"),patch=path.join(repo,"frentes/signal-interpreter/tareas-externas/COOPERACION-1N-20261208/SPRINT-0.10.65/R04/AC-C09-R02/AC-SI65-R04-C09-R02.patch"),sha=b=>createHash("sha256").update(b).digest("hex");
const git=(...args)=>execFileSync("git",args,{cwd:product,encoding:"utf8"}).trim();
const report={status:"FAIL",qualification:"exact product code, independent derived virtual-clock fixture only"};
try{
 if(execFileSync("git",["rev-parse","HEAD^"],{cwd:repo,encoding:"utf8"}).trim()!=="9b30c48cef2ff1613bc1ee09ff2f6a78c86ad6c7")throw Error("source ancestry");
 if(git("rev-parse","HEAD")!=="6b7d9f50b149dd92cd0b5b73eab538ddaf79ff4d"||sha(fs.readFileSync(patch))!=="4d343e240e703a6e9f7a71b150e062bfa449086cf7ec6df7ad4492ee1da740a0")throw Error("pin");
 git("apply","--check",patch);git("apply",patch);git("add","-A");report.tree=git("write-tree");if(report.tree!=="83c3ec125a190f7353dca26f7c9d7f2bd2f7980c")throw Error("minimal cut mismatch");
 const source=path.join(product,"tools/autoanswer-latency-regression-test.mjs"),raw=fs.readFileSync(source,"utf8"),pos=raw.indexOf("let cases=[];");
 if(pos<0||sha(fs.readFileSync(source))!=="bad18c01c1ae13444ac1d76fdf261f5a151d36c2cf05232aee1998a17a73a23a")throw Error("owner test pin");
 const prefix=raw.slice(0,pos);if(!prefix.includes("const H=")||!prefix.includes("const C="))throw Error("owner harness missing");
 const scratch=path.join(product,"tools/obs-missed-window-fixture.mjs"),code=prefix+"\n"+fs.readFileSync(path.join(here,"probe.mjs"),"utf8");if(fs.existsSync(scratch))throw Error("scratch collision");
 fs.writeFileSync(scratch,code);report.fixtureSha256=sha(code);
 try{const r=spawnSync("node",[scratch],{cwd:product,encoding:"utf8",timeout:120000,maxBuffer:4*1024*1024});const line=(r.stdout||"").split("\n").find(l=>l.startsWith("OBS_MISSED_WINDOW="));if(line)report.result=JSON.parse(line.slice("OBS_MISSED_WINDOW=".length));console.log(line??"NO_RESULT");if(r.stderr)console.error(r.stderr);if(r.status!==0||report.result?.status!=="PASS")throw Error("window diagnostic not passed");}
 finally{fs.unlinkSync(scratch)}
 if(git("write-tree")!==report.tree||git("diff","--name-only")!=="")throw Error("source modified");
 report.status="PASS";
}catch(e){report.error=String(e.stack||e);console.error(report.error);process.exitCode=1}
finally{fs.writeFileSync(path.join(here,"RESULT-WINDOW.json"),JSON.stringify(report,null,2)+"\n")}
