import test from "node:test";
import assert from "node:assert/strict";
import {readRecoveryJson,RecoveryBodyError,recoveryHeaders} from "../src/lib/recovery-http.ts";
import {createSessionToken,verifySessionToken,ownerSessionMatchesCredential} from "../src/lib/auth-core.ts";
import {createStudentSession,verifyStudentSession,studentSessionMatchesCredential} from "../src/lib/student-auth-core.ts";
const key="fixture-only-not-a-real-key-0123456789";
const headers={"Content-Type":"application/json"};
function req(body,extra={}){return new Request("https://fixture.test/recovery",{method:"POST",headers,body,...extra});}
function isStatus(status){return error=>error instanceof RecoveryBodyError&&error.status===status;}
test("bounded recovery JSON accepts JSON and rejects unsupported content type or declared oversize",async()=>{
 assert.deepEqual(await readRecoveryJson(req('{"x":1}'),32),{x:1});
 await assert.rejects(readRecoveryJson(req("{}",{headers:{"Content-Type":"text/plain"}}),32),isStatus(415));
 await assert.rejects(readRecoveryJson(req("{}",{headers:{...headers,"Content-Length":"33"}}),32),isStatus(413));
 await assert.rejects(readRecoveryJson(req("{}",{headers:{...headers,"Content-Length":"unknown"}}),32),isStatus(400));
});
test("chunked body with no declared size is cancelled at byte limit",async()=>{
 let cancelled=false;
 const stream=new ReadableStream({pull(c){c.enqueue(new Uint8Array(17));},cancel(){cancelled=true;}});
 await assert.rejects(readRecoveryJson(req(stream,{duplex:"half"}),32),isStatus(413));
 assert.equal(cancelled,true);
});
test("malformed JSON and invalid UTF-8 fail closed",async()=>{
 await assert.rejects(readRecoveryJson(req("{bad"),32),isStatus(400));
 await assert.rejects(readRecoveryJson(req(Uint8Array.from([0xff,0xfe])),32),isStatus(400));
});
test("recovery response security headers disallow cache, indexing and referrers",()=>{
 assert.match(recoveryHeaders["Cache-Control"],/no-store/);
 assert.equal(recoveryHeaders["CDN-Cache-Control"],"no-store");
 assert.equal(recoveryHeaders["Vercel-CDN-Cache-Control"],"no-store");
 assert.equal(recoveryHeaders["Referrer-Policy"],"no-referrer");
 assert.match(recoveryHeaders["X-Robots-Tag"],/noindex/);
 assert.equal(recoveryHeaders["X-Frame-Options"],"DENY");
});
test("teacher rotation must remain bound to the originally verified session credential",()=>{
 const c={username:"fixture-owner",email:"",passwordHash:"synthetic-hash-a",forcePasswordChange:false};
 const u=verifySessionToken(createSessionToken(c,key,100),c,key,101);assert.ok(u);
 assert.equal(ownerSessionMatchesCredential(u,c,key,101),true);
 assert.equal(ownerSessionMatchesCredential(u,{...c,passwordHash:"synthetic-hash-b"},key,101),false);
 assert.equal(ownerSessionMatchesCredential(u,c,key,100000),false);
});
test("student rotation rejects a stale session and any other assignment",()=>{
 const c={role:"student",username:"fixture-student",studentId:"fixture-assignment",passwordHash:"synthetic-hash-a",forcePasswordChange:false};
 const u=verifyStudentSession(createStudentSession(c,key,100),c,key,101);assert.ok(u);
 assert.equal(studentSessionMatchesCredential(u,c,key,101),true);
 assert.equal(studentSessionMatchesCredential(u,{...c,passwordHash:"synthetic-hash-b"},key,101),false);
 assert.equal(studentSessionMatchesCredential(u,{...c,studentId:"different"},key,101),false);
});
