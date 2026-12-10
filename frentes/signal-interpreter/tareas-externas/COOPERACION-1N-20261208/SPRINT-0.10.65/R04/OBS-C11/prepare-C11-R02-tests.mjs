import fs from "node:fs";import path from "node:path";import {createHash} from "node:crypto";
const [src,fixture,dir]=process.argv.slice(2),sha=v=>createHash("sha256").update(v).digest("hex");
const source=fs.readFileSync(path.join(src,"tools/obs-rpc-drive-c10-test.mjs"),"utf8");if(sha(source)!=="8f188159b4e57136940cce05dde4c6cc1a3c294722e2931f89c48710a3321ecf")throw Error("fixture preimage");
let s=source;function rep(a,b){if(s.split(a).length!==2)throw Error("anchor "+a);s=s.replace(a,()=>b)}
rep("activeAfter=null;","activeAfter=null,rpcMutation=null;");
rep("map(k=>[k,structuredClone(storage[k])])","map(k=>[k,structuredClone([\"signalObsRpcIndexAnchorV1\",\"siDriveRpcArchiveBindingV1\",\"siDriveRpcArchiveRecordV1\"].includes(k)&&storage[k]&&typeof storage[k]===\"object\"?Object.fromEntries(Object.entries(storage[k]).reverse()):storage[k])])");
rep("Object.assign(storage,structuredClone(values));","Object.assign(storage,structuredClone(values));if(rpcMutation===\"bind\"&&values.siDriveRpcArchiveBindingV1)storage.siDriveRpcArchiveBindingV1.subject=\"changed-fixture-subject\";if(rpcMutation===\"receipt\"&&values.siDriveRpcArchiveRecordV1?.verified===true)storage.siDriveRpcArchiveRecordV1.sha256=\"0\".repeat(64);");
rep("setDeny:x=>deny=x,","setRpcMutation:x=>rpcMutation=x,setDeny:x=>deny=x,");
s+=`
await check("RPC binding readback mismatch blocks remote publication",async()=>{const h=harness(),f=rpcFixture(h);await f.persist(f.record());h.setRpcMutation("bind");const r=await f.c.archiveOne();assert.equal(r.status,"ARCHIVE_UNVERIFIED");assert.equal(rpcFiles(h).length,0);assert.equal(rpcStorage(h).entries.length,1);assert.equal(rpcStorage(h).watermarks.length,0);});
await check("RPC receipt readback mismatch preserves local cut and frozen intent",async()=>{const h=harness(),f=rpcFixture(h);await f.persist(f.record());h.setRpcMutation("receipt");const r=await f.c.archiveOne();assert.equal(r.status,"ARCHIVE_UNVERIFIED");assert.equal(rpcFiles(h).length,1);assert.equal(rpcStorage(h).entries.length,1);assert.equal(rpcStorage(h).watermarks.length,0);assert.ok(rpcStorage(h).pendingArchive);});
console.log("OBS_R04_C11_R02_DRIVE_CHECKS="+count+"; MOCK_ONLY");
`;
fs.mkdirSync(path.join(fixture,"tools"),{recursive:true});for(const f of ["fixture-indexed-metadata.mjs","observability-model-context-access.mjs"])fs.copyFileSync(path.join(src,"tools",f),path.join(fixture,"tools",f));fs.writeFileSync(path.join(fixture,"tools/obs-rpc-drive-c11-r02-test.mjs"),s);fs.writeFileSync(path.join(dir,"obs-rpc-drive-c11-r02-test.mjs"),s);
