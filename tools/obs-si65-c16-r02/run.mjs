import fs from "node:fs";import path from "node:path";import os from "node:os";import {fileURLToPath,pathToFileURL} from "node:url";import {createHash,generateKeyPairSync} from "node:crypto";import {execFileSync} from "node:child_process";
const here=path.dirname(fileURLToPath(import.meta.url)),repo=path.resolve(here,"../.."),sha=x=>createHash("sha256").update(x).digest("hex");
const runtime=fs.readFileSync(path.join(repo,"frentes/signal-interpreter/tareas-externas/COOPERACION-1N-20261208/SPRINT-0.10.65/R04/OBS-C12-R02/obs-rpc-runtime-c12-r02.js")),db=fs.readFileSync(path.join(repo,"product/extension/telemetry-db.js"));
if(sha(runtime)!=="d4413e5e1593b0333fc2204fa17aa2c1119636ce73b8ca579ba30e0f02132d6e"||sha(db)!=="b510351db86fba0dad9843a1c1a283ba419f20cb53723c47d7e4b467fce5a56c")throw Error("source pin");
if(execFileSync("git",["rev-parse","HEAD^"],{cwd:repo,encoding:"utf8"}).trim()!=="8dcb0c8efa3c376aa36ca8359df0048d889181b4")throw Error("parent");
const {chromium}=await import(pathToFileURL(path.join(process.env.RUNNER_TEMP,"obs-c15-deps/node_modules/playwright/index.mjs")).href);
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"obs-c15-")),ext=path.join(tmp,"extension"),profile=path.join(tmp,"profile");fs.mkdirSync(ext);
const pub=generateKeyPairSync("rsa",{modulusLength:2048}).publicKey.export({type:"spki",format:"der"}),key=pub.toString("base64"),eid=sha(pub).slice(0,32).replace(/./g,c=>"abcdefghijklmnop"[parseInt(c,16)]);
fs.writeFileSync(path.join(ext,"manifest.json"),JSON.stringify({manifest_version:3,name:"OBS C15 native transport fixture",version:"0.0.1",permissions:["storage"],background:{service_worker:"worker.js",type:"module"},key}));
fs.writeFileSync(path.join(ext,"obs-rpc-runtime.js"),runtime);fs.writeFileSync(path.join(ext,"telemetry-db.js"),db);
fs.copyFileSync(path.join(here,"worker.js"),path.join(ext,"worker.js"));fs.copyFileSync(path.join(here,"client.js"),path.join(ext,"client.js"));fs.copyFileSync(path.join(repo,"tools/obs-si65-c16-r02/shared-rpc-coordinator.mjs"),path.join(ext,"shared-rpc-coordinator.mjs"));
for(const n of ["fixture","other","control"])fs.writeFileSync(path.join(ext,n+".html"),'<!doctype html><meta charset="utf-8"><script src="obs-rpc-runtime.js"></script><script src="client.js"></script><p>Offline fixture</p>');
const receipt={status:"FAIL",results:[],scope:"exact C16 candidate, real native extension messaging, sender metadata, client and worker source, one actual IndexedDB custodian; synthetic authority and archive; no live platform, audio, Drive or product mount",runtimeSha256:sha(runtime),head:execFileSync("git",["rev-parse","HEAD"],{cwd:repo,encoding:"utf8"}).trim()};
function check(name,v,detail=null){receipt.results.push({name,pass:!!v,detail});if(!v)throw Error(name+" "+JSON.stringify(detail))}
let ctx,instance,cuts;
const launch=async()=>{const c=await chromium.launchPersistentContext(profile,{channel:"chromium",headless:true,args:["--disable-gpu","--disable-background-networking","--disable-sync","--disable-component-update","--no-first-run","--no-default-browser-check","--host-resolver-rules=MAP * ~NOTFOUND","--disable-extensions-except="+ext,"--load-extension="+ext]});await c.route(/^https?:\/\//,r=>r.abort());return c};
const page=async(n)=>{const p=await ctx.newPage();await p.goto("chrome-extension://"+eid+"/"+n+".html",{timeout:20000});await p.waitForFunction(()=>typeof window.sendFixture==="function",{},{timeout:10000});return p};
const send=(p,m)=>p.evaluate(m=>window.sendFixture(m),m);
try{
 ctx=await launch();const a=await page("fixture"),other=await page("other"),clone=await page("fixture"),ctl=await page("control");
 cuts=await a.evaluate(()=>window.prepare());check("two-exact-synthetic-cuts",cuts.length===2&&cuts.every(x=>x.closed));
 let r=await send(other,{kind:"BIND",epoch:cuts[0].processEpoch});check("foreign-url-binding-denied",r.status==="SOURCE_DENIED",r.status);
 r=await a.evaluate(()=>window.bind());check("native-browser-sender-bound",r.status==="BOUND"&&r.senderVerified===true,r.status);
 r=await clone.evaluate(()=>window.bind());check("second-document-cannot-bind",r.status==="ALREADY_BOUND",r.status);
 r=await send(other,{kind:"OFFER",cut:cuts[0],sender:{documentId:"forged",frameId:0}});check("payload-sender-spoof-denied",r.status==="SOURCE_DENIED",r.status);
 r=await send(clone,{kind:"OFFER",cut:cuts[0]});check("same-url-other-document-denied",r.status==="SOURCE_DENIED",r.status);
 r=await send(a,{kind:"OFFER",cut:{...cuts[0],processEpoch:"00000000000000000000000000000902"}});check("epoch-spoof-denied",r.status==="CUT_DENIED",r.status);
 r=await send(a,{kind:"OFFER",cut:cuts[1]});check("native-second-segment-readback-ack",r.status==="READBACK_VERIFIED"&&r.ack?.segment===2,r.status);const ack2=r.ack;
 let o=await a.evaluate(a=>window.accept(a),ack2);check("second-ack-not-prefix",o.ok&&o.releasedThrough===0,o);
 r=await send(ctl,{kind:"ARCHIVE"});check("missing-prefix-not-pruned",r.archiveStatus==="NO_RELEASE_PROOF_OR_WATERMARK_CAP"&&r.retained===1&&r.archiveCalls===0,r.archiveStatus);
 r=await send(a,{kind:"OFFER",cut:cuts[0]});check("native-first-segment-readback-ack",r.status==="READBACK_VERIFIED"&&r.ack?.segment===1,r.status);const ack1=r.ack;
 o=await a.evaluate(a=>window.accept(a),{...ack1,revision:ack1.revision+1});check("altered-ack-does-not-release",!o.ok&&o.releasedThrough===0,o);
 o=await a.evaluate(a=>window.accept(a),ack1);check("exact-acks-release-contiguous-prefix",o.ok&&o.releasedThrough===2,o);
 r=await send(ctl,{kind:"INSPECT"});instance=r.instance;
 check("timeout-and-late-evidence-durably-observed",r.retained===2&&r.entries.some(x=>x.segment===1&&x.hasTimeout&&x.hasLate&&x.summaryCount===1),r.entries);
 r=await send(ctl,{kind:"ARCHIVE"});check("no-archive-before-authenticated-confirmation",r.archiveStatus==="NO_RELEASE_PROOF_OR_WATERMARK_CAP"&&r.retained===2&&r.archiveCalls===0,r.archiveStatus);
 r=await send(clone,{kind:"CONFIRM",through:2,acks:[ack1,ack2]});check("foreign-doc-confirm-denied",r.status==="SOURCE_DENIED",r.status);
 r=await send(a,{kind:"CONFIRM",through:2,acks:[{...ack1,sequence:ack1.sequence+1},ack2]});check("altered-confirmation-denied",r.status==="PROOF_DENIED",r.status);
 r=await send(a,{kind:"CONFIRM",through:2,acks:[ack1,ack2]});check("authenticated-exact-prefix-confirmed",r.status==="CONFIRMED"&&r.through===2,r.status);
 r=await send(ctl,{kind:"ARCHIVE"});check("first-archive-readback-only-then-prune",r.archiveStatus==="ARCHIVED_READBACK_VERIFIED"&&r.retained===1&&r.floors===1&&r.archiveCalls===1,r.archiveStatus);

 r=await send(ctl,{kind:"WORKER_DRAIN"});check("worker-shares-the-single-native-custodian",r.status==="READBACK_VERIFIED"&&r.acks===2&&r.factoryCount===1,r);
 r=await send(ctl,{kind:"INSPECT"});check("worker-client-evidence-same-store",r.retained===3&&r.entries.filter(x=>x.source==="WORKER").length===2&&r.entries.filter(x=>x.source==="CLIENT").length===1&&r.factoryCount===1,r.entries);
 await ctx.close();ctx=null;
 ctx=await launch();const a2=await page("fixture"),ctl2=await page("control");
 r=await send(ctl2,{kind:"INSPECT"});check("actual-browser-restart-retains-evidence",r.instance!==instance&&r.retained===3&&r.entries.some(x=>x.source==="CLIENT"&&x.segment===2&&x.summaryCount===1)&&r.entries.filter(x=>x.source==="WORKER").length===2&&r.floors===1&&r.through===0,r.entries);
 r=await a2.evaluate(()=>window.bind());check("restart-does-not-infer-new-genesis-or-binding",r.status==="EXPLICIT_REBIND_REQUIRED",r.status);
 r=await send(a2,{kind:"OFFER",cut:cuts[0]});check("unbound-replay-after-restart-denied",r.status==="SOURCE_DENIED",r.status);
 r=await send(ctl2,{kind:"ARCHIVE"});check("restart-without-release-proof-retains-prefix",r.archiveStatus==="NO_RELEASE_PROOF_OR_WATERMARK_CAP"&&r.retained===3&&r.floors===1&&r.archiveCalls===0,r.archiveStatus);
 receipt.status="PASS";console.log("OBS_C16_R02_NATIVE "+JSON.stringify({status:receipt.status,checks:receipt.results.length,results:receipt.results,scope:receipt.scope}));
}catch(e){receipt.error=String(e.stack||e);console.error(receipt.error);console.log("OBS_C16_R02_NATIVE "+JSON.stringify({status:"FAIL",checks:receipt.results.length,results:receipt.results,error:receipt.error}));process.exitCode=1}
finally{if(ctx)await ctx.close();fs.rmSync(tmp,{recursive:true,force:true});receipt.profileRemoved=!fs.existsSync(tmp);fs.writeFileSync(path.join(here,"RESULT-C16-R02-NATIVE.json"),JSON.stringify(receipt,null,2)+"\n")}
