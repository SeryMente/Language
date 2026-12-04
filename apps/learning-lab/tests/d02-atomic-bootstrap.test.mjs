import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {rootId,studentId} from "./fixtures/mock-drive.mjs";
const script=fileURLToPath(new URL("../scripts/prepare-d02-atomic-anchor.mjs",import.meta.url));
const preload=new URL("./fixtures/cloud-bootstrap-mock.mjs",import.meta.url).href;
const sha=x=>createHash("sha256").update(x).digest("hex");
function run(mode){
 const x=spawnSync(process.execPath,["--import",preload,script,mode],{encoding:"utf8",timeout:15000});
 assert.equal(x.status,0,x.stdout+"\n"+x.stderr);
 for(const forbidden of [rootId,studentId,"fixture-secret","fixture-refresh","fixture-access","fixture-client","fixture-owner","fixture-student"])assert.ok(!x.stdout.includes(forbidden),"Output must not expose "+forbidden);
 const report=JSON.parse(x.stdout.match(/^ABDF_D02_BOOTSTRAP_REPORT:(.+)$/m)[1]);
 assert.equal(report.scope,"synthetic-fixture");assert.equal(report.realLearnerWrites,false);assert.equal(report.credentialsExposed,false);
 return{report,output:x.stdout};
}
test("cloud bootstrap fixture: verified atomic provider collision, exact winner, cleanup, derived anchor only",()=>{
 const x=run("reserve");assert.equal(x.report.status,"PASS_PROVIDER_RESERVATION");
 assert.deepEqual(x.report.probe.statuses.slice().sort((a,b)=>a-b),[200,409]);
 assert.equal(x.report.probe.private,true);assert.equal(x.report.probe.exactWinner,true);assert.equal(x.report.probe.cleaned,true);
 const a=JSON.parse(Buffer.from(x.output.match(/^ABDF_D02_DERIVED_ANCHOR_BASE64:(.+)$/m)[1],"base64").toString("utf8"));
 assert.deepEqual(Object.keys(a).sort(),["firstSlot","legacyDigest","legacyHead","scopeSha256","version"]);
 assert.equal(a.scopeSha256,sha(JSON.stringify(["abdf-d02-atomic-v2",rootId,studentId])));
 assert.equal(x.report.anchorSha256,sha(JSON.stringify(a)));
 assert.ok(!JSON.stringify(a).includes(rootId)&&!JSON.stringify(a).includes(studentId));
});
test("cloud bootstrap verification is read-only; installed anchor verified and never reissued",()=>{
 const x=run("verify");assert.equal(x.report.status,"PASS_ANCHOR_READ_ONLY_VERIFY");assert.equal(x.report.writeMode,"atomic-v2");assert.ok(!x.output.includes("ABDF_D02_DERIVED_ANCHOR_BASE64:"));assert.equal(x.report.probe,undefined);
});
