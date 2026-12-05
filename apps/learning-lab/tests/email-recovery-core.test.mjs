import test from "node:test";
import assert from "node:assert/strict";
import {credentialTag,validEmail} from "../src/lib/email-recovery-core.ts";
import {parseAuthStateConfig,authStateScope} from "../src/lib/auth-state.ts";
const secret="synthetic-recovery-fixture-only-0123456789";
const pw=n=>"scrypt$"+"1".repeat(32)+"$"+String(n).repeat(128);
const owner={username:"fixture-owner",passwordHash:pw(1),forcePasswordChange:true};
const student={username:"fixture-student",passwordHash:pw(2),forcePasswordChange:true};
const sid="student-1f000000-0000-4000-8000-000000000001";
const config={version:2,origin:"https://example.test",accounts:[{key:"owner",username:owner.username,email:"owner@example.test",baselineTag:credentialTag("owner",owner,secret)},{key:sid,username:student.username,email:"student@example.test",baselineTag:credentialTag(sid,student,secret)}]};
test("strict HTTPS verified role binding and canonical stable installation scope",()=>{
 const c=parseAuthStateConfig(JSON.stringify(config));assert.deepEqual(c,config);
 assert.equal(authStateScope(c,secret),authStateScope(parseAuthStateConfig(JSON.stringify({...config,accounts:[...config.accounts].reverse()})),secret));
 assert.throws(()=>parseAuthStateConfig(JSON.stringify({...config,origin:"https://example.test/path"})));
 assert.throws(()=>parseAuthStateConfig(JSON.stringify({...config,version:1})));
 assert.throws(()=>parseAuthStateConfig(JSON.stringify({...config,accounts:[config.accounts[0],{...config.accounts[1],email:config.accounts[0].email}]})));
 assert.equal(parseAuthStateConfig(undefined),null);
 assert.equal(validEmail("owner@example.test"),true);assert.equal(validEmail("owner@example.test\r\nBcc: bad@example.test"),false);
});
test("credential tags bind the original account, password hash and first-login requirement",()=>{
 assert.notEqual(credentialTag("owner",owner,secret),credentialTag("owner",{...owner,passwordHash:pw(2)},secret));
 assert.notEqual(credentialTag("owner",owner,secret),credentialTag("owner",{...owner,forcePasswordChange:false},secret));
 assert.notEqual(credentialTag("owner",owner,secret),credentialTag(sid,owner,secret));
 assert.throws(()=>credentialTag("owner",owner,"short"));
});
