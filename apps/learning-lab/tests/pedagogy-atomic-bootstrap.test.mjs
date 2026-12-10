import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {sha,rootId,studentId,otherId} from "./fixtures/mock-drive.mjs";
const script=fileURLToPath(new URL("../scripts/prepare-pedagogy-atomic-anchor.mjs",import.meta.url));
const preload=new URL("./fixtures/pedagogy-bootstrap-mock.mjs",import.meta.url).href;
function run(mode,scenario="normal",extra={}){
 const env={...process.env,ABDF_PEDAGOGY_TEST_SCENARIO:scenario,...extra};
 const r=spawnSync(process.execPath,["--import",preload,script,mode],{env,encoding:"utf8",timeout:15000});
 const line=r.stdout.match(/^ABDF_PEDAGOGY_BOOTSTRAP_REPORT:(.+)$/m);
 assert.ok(line,r.stdout+"\n"+r.stderr);
 for(const s of [rootId,studentId,otherId,"fixture-secret","fixture-refresh","fixture-owner","fixture-student","Synthetic second assignment"])assert.ok(!r.stdout.includes(s),"Private configuration leaked");
 const report=JSON.parse(line[1]);assert.equal(report.learnerWrites,false);assert.equal(report.activated,false);
 return{status:r.status,report,stdout:r.stdout};
}
test("pedagogical bootstrap inspects and verifies installed anchors without reissuing",()=>{
 const i=run("inspect");assert.equal(i.status,0);assert.equal(i.report.status,"PASS_INSPECT");
 const v=run("verify");assert.equal(v.status,0);assert.equal(v.report.status,"PASS_READ_ONLY_VERIFY");assert.equal(v.report.writeMode,"atomic-v2");
 assert.ok(!v.stdout.includes("DERIVED_ANCHOR_BASE64"));
 const blocked=run("reserve");assert.equal(blocked.status,1);assert.equal(blocked.report.reason,"PREFIX_OR_PROVIDER_GATE");
});
test("pedagogical bootstrap reserves only explicit configured scope and exact prefix",()=>{
 const r=run("reserve","empty-primary");assert.equal(r.status,0);assert.equal(r.report.status,"PASS_RESERVED_NOT_ACTIVATED");
 const a=JSON.parse(Buffer.from(r.stdout.match(/^ABDF_PEDAGOGY_DERIVED_ANCHOR_BASE64:(.+)$/m)[1],"base64").toString());
 assert.deepEqual(Object.keys(a).sort(),["firstSlot","legacyDigest","scopeSha256","version"]);
 assert.equal(a.scopeSha256,sha(JSON.stringify(["abdf-pedagogy-atomic-v2",rootId,studentId])));
 assert.equal(a.legacyDigest,sha("[]"));assert.equal(r.report.anchorSha256,sha(JSON.stringify(a)));
 const wrong=run("reserve","wrong-prefix");assert.equal(wrong.status,1);assert.equal(wrong.report.reason,"PREFIX_OR_PROVIDER_GATE");assert.ok(!wrong.stdout.includes("DERIVED_ANCHOR_BASE64"));
 const noAttestation=run("reserve","no-provider");assert.equal(noAttestation.status,1);assert.equal(noAttestation.report.reason,"PREFIX_OR_PROVIDER_GATE");
 const unconfigured=run("inspect","unknown-student");assert.equal(unconfigured.status,1);assert.equal(unconfigured.report.reason,"ASSIGNMENT_NOT_CONFIGURED");
 const b=run("inspect","second-student");assert.equal(b.status,0);assert.equal(b.report.goalCount,2);assert.equal(b.report.exchangeCount,1);assert.notEqual(b.report.legacyDigest,sha("[]"));
});
