import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,readFile,writeFile,rm,link,symlink,chmod} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {prepareAndSeedAuthConfig} from "../scripts/auth-bootstrap-persistence.mjs";
const config={version:2,origin:"https://fixture.example.test",accounts:[{key:"owner",username:"fixture",email:"fixture@example.test",baselineTag:"1".repeat(64)}]};
async function fixture(fn){
 const dir=await mkdtemp(join(tmpdir(),"abdf-enrollment-fixture-"));
 try{const repoRoot=join(dir,"repo");await mkdir(repoRoot);await fn({dir,repoRoot,output:join(dir,"prepared.json")});}
 finally{await rm(dir,{recursive:true,force:true});}
}
test("private config is verified before seed; exact retry is idempotent",()=>fixture(async({output,repoRoot})=>{
 let calls=0;
 const seed=async()=>{assert.equal(await readFile(output,"utf8"),JSON.stringify(config));calls++;};
 await prepareAndSeedAuthConfig(output,config,seed,{repoRoot});
 await prepareAndSeedAuthConfig(output,config,seed,{repoRoot});
 assert.equal(calls,2);
}));
test("failed database transaction preserves exact private config for reconciliation",()=>fixture(async({output,repoRoot})=>{
 await assert.rejects(prepareAndSeedAuthConfig(output,config,async()=>{throw Error("fixture ambiguous transaction");},{repoRoot}),/fixture ambiguous transaction/);
 assert.equal(await readFile(output,"utf8"),JSON.stringify(config));
 let calls=0;
 await prepareAndSeedAuthConfig(output,config,async()=>{calls++;},{repoRoot});
 assert.equal(calls,1);
}));
test("different existing output is not overwritten and seed is never called",()=>fixture(async({output,repoRoot})=>{
 await writeFile(output,"different fixture",{mode:0o600});let calls=0;
 await assert.rejects(prepareAndSeedAuthConfig(output,config,async()=>{calls++;},{repoRoot}));
 assert.equal(await readFile(output,"utf8"),"different fixture");assert.equal(calls,0);
}));
test("reject repository output and nonexistent parent before seed",()=>fixture(async({dir,repoRoot})=>{
 let calls=0;const seed=async()=>{calls++;};
 await assert.rejects(prepareAndSeedAuthConfig(join(repoRoot,"forbidden.json"),config,seed,{repoRoot}));
 await assert.rejects(prepareAndSeedAuthConfig(join(dir,"missing","prepared.json"),config,seed,{repoRoot}));
 assert.equal(calls,0);
}));
test("reject aliased private output",()=>fixture(async({dir,output,repoRoot})=>{
 const target=join(dir,"other.json");await writeFile(target,JSON.stringify(config),{mode:0o600});await link(target,output);
 let calls=0;
 await assert.rejects(prepareAndSeedAuthConfig(output,config,async()=>{calls++;},{repoRoot}));
 assert.equal(calls,0);assert.equal(await readFile(target,"utf8"),JSON.stringify(config));
}));
test("reject symlink and overly broad permissions before database write",{skip:process.platform==="win32"},()=>fixture(async({dir,output,repoRoot})=>{
 const target=join(dir,"other.json");await writeFile(target,JSON.stringify(config),{mode:0o600});await symlink(target,output);
 let calls=0;const seed=async()=>{calls++;};
 await assert.rejects(prepareAndSeedAuthConfig(output,config,seed,{repoRoot}));
 await rm(output);await writeFile(output,JSON.stringify(config),{mode:0o600});await chmod(output,0o644);
 await assert.rejects(prepareAndSeedAuthConfig(output,config,seed,{repoRoot}));
 assert.equal(calls,0);
}));
