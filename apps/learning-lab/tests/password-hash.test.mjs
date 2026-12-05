import test from "node:test";
import assert from "node:assert/strict";
import {scryptSync} from "node:crypto";
import {hashPassword,verifyPassword,validPasswordHash,validNewPasswordHash} from "../src/lib/password-hash.ts";
test("legacy password verification stays compatible, never requires existing password reset",async()=>{
 const pw="synthetic-fixture-legacy-42",salt="1".repeat(32),hash="scrypt$"+salt+"$"+scryptSync(pw,salt,64).toString("hex");
 assert.ok(validPasswordHash(hash));assert.equal(validNewPasswordHash(hash),false);
 assert.equal(await verifyPassword(pw,hash),true);assert.equal(await verifyPassword("wrong",hash),false);
});
test("new credentials use a stronger versioned scrypt profile with random independent salts",async()=>{
 const pw="synthetic-fixture-v2-42",start=performance.now();
 const a=await hashPassword(pw),b=await hashPassword(pw);
 assert.ok(validNewPasswordHash(a)&&validNewPasswordHash(b));assert.notEqual(a,b);
 assert.equal(await verifyPassword(pw,a),true);assert.equal(await verifyPassword("wrong",a),false);
 assert.equal(await verifyPassword(pw,a.replace("scrypt2","scrypt")),false);
 assert.equal(await verifyPassword(pw,"scrypt999$"+a.split("$").slice(1).join("$")),false);
 console.log("KDF_FIXTURE_5_DERIVATIONS_MS="+Math.round(performance.now()-start));
});
