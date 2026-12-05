import test from "node:test";
import assert from "node:assert/strict";
import {useMockDrive} from "./fixtures/mock-drive.mjs";
import * as drive from "../src/lib/pilot-drive.ts";
const mock=useMockDrive();
const nonce=Buffer.alloc(12,1).toString("base64url");
const body=Buffer.alloc(64,2).toString("base64url");
const proof=Buffer.alloc(32,3).toString("base64url");
test("private onboarding notes reveal exactly once",async()=>{
 assert.equal(typeof drive.createPrivateNote,"function");
 const n=await drive.createPrivateNote({nonce,body,proof},1000);
 assert.ok(n.id);
 assert.equal(await drive.revealPrivateNote(n.id,Buffer.alloc(32,4).toString("base64url"),1001),null);
 const out=await Promise.all([drive.revealPrivateNote(n.id,proof,1001),drive.revealPrivateNote(n.id,proof,1001)]);
 assert.equal(out.filter(Boolean).length,1);
 assert.deepEqual(out.find(Boolean),{nonce,body});
 assert.equal(await drive.revealPrivateNote(n.id,proof,1002),null);
});
test("expired or invalid notes fail closed",async()=>{
 const n=await drive.createPrivateNote({nonce,body,proof},1000);
 assert.equal(await drive.revealPrivateNote(n.id,proof,1000+48*3600*1000),null);
 await assert.rejects(()=>drive.createPrivateNote({nonce:"bad",body,proof},1000));
 await assert.rejects(()=>drive.createPrivateNote({nonce,body:"not valid",proof},1000));
});
test("private folder and ambiguous claim are enforced",async()=>{
 const n=await drive.createPrivateNote({nonce,body,proof},1000);
 mock.root.shared=true;
 await assert.rejects(()=>drive.revealPrivateNote(n.id,proof,1001));
 mock.root.shared=false;
 mock.controls.failAtomicAfter=true;
 await assert.rejects(()=>drive.revealPrivateNote(n.id,proof,1001));
 assert.equal(await drive.revealPrivateNote(n.id,proof,1001),null);
});
