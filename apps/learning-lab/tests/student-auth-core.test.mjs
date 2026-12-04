import test from "node:test";
import assert from "node:assert/strict";
import { createStudentSession, verifyStudentSession, studentMayAccess } from "../src/lib/student-auth-core.ts";
import { createSessionToken, verifySessionToken } from "../src/lib/auth-core.ts";
const key="synthetic-key-only-for-ABDF-test-0123456789";
const account={role:"student",username:"fixture-student",studentId:"fixture-assignment",passwordHash:"fixture-hash",forcePasswordChange:false};
test("student session is bound to the assigned resource",()=>{
  const session=verifyStudentSession(createStudentSession(account,key,100),account,key,101);
  assert.ok(studentMayAccess(session,account.studentId));
  assert.equal(studentMayAccess(session,"foreign-resource"),false);
});
test("student token is not an owner session, and owner token is not a student session",()=>{
  const {username,passwordHash,forcePasswordChange}=account;
  const owner={username,email:"",passwordHash,forcePasswordChange};
  assert.equal(verifySessionToken(createStudentSession(account,key,100),owner,key,101),null);
  assert.equal(verifyStudentSession(createSessionToken(owner,key,100),account,key,101),null);
});
test("credential rotation and assignment changes invalidate old tokens",()=>{
  const token=createStudentSession(account,key,100);
  assert.equal(verifyStudentSession(token,{...account,passwordHash:"changed"},key,101),null);
  assert.equal(verifyStudentSession(token,{...account,studentId:"other"},key,101),null);
});
test("bootstrap password change, expiry and tampering fail closed",()=>{
  const pending={...account,forcePasswordChange:true};
  const session=verifyStudentSession(createStudentSession(pending,key,100),pending,key,101);
  assert.equal(studentMayAccess(session,account.studentId),false);
  const token=createStudentSession(account,key,100);
  assert.equal(verifyStudentSession(token,account,key,43300),null);
  assert.equal(verifyStudentSession(token+"x",account,key,101),null);
  assert.equal(verifyStudentSession(token,account,key+"wrong",101),null);
});