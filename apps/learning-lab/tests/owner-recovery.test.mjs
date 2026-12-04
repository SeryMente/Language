import test from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {createRecoveryGrant,parseRecoveryGrant,matchesRecoveryCode,recoveryBound,recoveryGrantDigest,sha256} from "../src/lib/owner-recovery-core.ts";
import {useMockDrive,rootId} from "./fixtures/mock-drive.mjs";
const secret="fixture-only-not-a-real-secret-01234567890123456789",code=randomBytes(32).toString("base64url");
const c={username:"fixture-owner",email:"",passwordHash:"scrypt$"+"1".repeat(32)+"$"+"2".repeat(128),forcePasswordChange:false};
test("owner recovery only exact high-entropy code, valid time and bound owner/root/credential",()=>{
 const g=createRecoveryGrant(sha256(code),c,rootId,"fixture_slot_00001",secret,100);
 assert.equal(matchesRecoveryCode(g,code),true);assert.equal(matchesRecoveryCode(g,randomBytes(32).toString("base64url")),false);assert.equal(matchesRecoveryCode(g,"x".repeat(43)),false);
 assert.equal(recoveryBound(g,c,rootId,secret),true);
 assert.equal(recoveryBound(g,{...c,passwordHash:"scrypt$"+"1".repeat(32)+"$"+"3".repeat(128)},rootId,secret),false);
 assert.equal(recoveryBound(g,{...c,username:"other"},rootId,secret),false);
 assert.equal(recoveryBound(g,c,"fixture_root_other",secret),false);
 assert.equal(recoveryBound(g,c,rootId,secret+"other"),false);
 assert.deepEqual(parseRecoveryGrant(JSON.stringify(g),101),g);assert.equal(parseRecoveryGrant(JSON.stringify(g),3700),null);assert.equal(parseRecoveryGrant(JSON.stringify(g),99),null);assert.equal(parseRecoveryGrant(JSON.stringify({...g,expiresAt:3701}),101),null);assert.equal(parseRecoveryGrant(undefined,101),null);
 assert.equal(parseRecoveryGrant(JSON.stringify({...g,extra:true}),101),null);
});
test("owner recovery atomic claim: exactly one provider create, no student credential write, no code persisted",async()=>{
 const mock=useMockDrive(),{reserveOwnerRecoverySlot,claimOwnerRecovery}=await import("../src/lib/pilot-drive.ts"),other=await import("../src/lib/pilot-drive.ts?recovery-worker");
 const {root,slotId}=await reserveOwnerRecoverySlot(),g=createRecoveryGrant(sha256(code),c,root,slotId,secret),hash=recoveryGrantDigest(g);
 const results=await Promise.all([claimOwnerRecovery(root,slotId,hash,"recover"),other.claimOwnerRecovery(root,slotId,hash,"change")]);assert.deepEqual(results.slice().sort(),[false,true]);
 assert.equal(await claimOwnerRecovery(root,slotId,hash,"recover"),false);
 assert.equal(mock.objects.size,1);const m=mock.objects.get(slotId);
 assert.equal(m.meta.appProperties.accountRole,"owner");assert.equal(m.meta.appProperties.abdfKind,"abdf-owner-recovery-use-v1");assert.ok(!m.bytes.toString().includes(code)&&!m.bytes.toString().includes(c.passwordHash));
});
