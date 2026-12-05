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

// Lifecycle and revocation regression coverage for Secure Delivery.
test("confirmed disclosure removes the encrypted payload but retains its claim",async()=>{
 const n=await drive.createPrivateNote({nonce,body,proof});
 const claim=JSON.parse(mock.objects.get(n.id).bytes.toString()).claim;
 assert.deepEqual(await drive.revealPrivateNote(n.id,proof),{nonce,body});
 assert.equal(mock.objects.has(n.id),false);
 assert.equal(mock.objects.get(claim).meta.appProperties.abdfKind,"abdf-private-note-claim-v1");
 assert.equal(await drive.revealPrivateNote(n.id,proof),null);
});
test("revocation is proof-bound and competes on the same atomic slot",async()=>{
 const n=await drive.createPrivateNote({nonce,body,proof});
 assert.equal(await drive.revokePrivateNote(n.id,Buffer.alloc(32,9).toString("base64url")),false);
 assert.equal(await drive.revokePrivateNote(n.id,proof),true);
 assert.equal(mock.objects.has(n.id),false);
 assert.equal(await drive.revealPrivateNote(n.id,proof),null);
 const b=await drive.createPrivateNote({nonce,body,proof});
 const [opened,revoked]=await Promise.all([drive.revealPrivateNote(b.id,proof),drive.revokePrivateNote(b.id,proof)]);
 assert.equal(Number(Boolean(opened))+Number(revoked),1);
 assert.equal(await drive.revealPrivateNote(b.id,proof),null);
});
test("provider cleanup failure cannot reopen a delivery",async()=>{
 const n=await drive.createPrivateNote({nonce,body,proof});
 mock.controls.failNoteDelete=true;
 try{assert.deepEqual(await drive.revealPrivateNote(n.id,proof),{nonce,body});assert.equal(mock.objects.has(n.id),true);assert.equal(await drive.revealPrivateNote(n.id,proof),null);}
 finally{mock.controls.failNoteDelete=false;}
});
test("bounded expired cleanup deletes only verified delivery records and leaves active data",async()=>{
 const now=Date.now(),expired=await drive.createPrivateNote({nonce,body,proof},now-49*3600000),active=await drive.createPrivateNote({nonce,body,proof},now);
 mock.objects.get(expired.id).meta.createdTime=new Date(now-49*3600000).toISOString();
 const another={meta:{id:"unrelated_fixture",name:"Unrelated",parents:[mock.root.id],shared:false,trashed:false,appProperties:{abdfKind:"abdf-practice-v1"},createdTime:new Date(now-100*3600000).toISOString()},bytes:Buffer.from("unrelated fixture")};
 mock.objects.set(another.meta.id,another);
 const result=await drive.cleanupPrivateNotes(now);
 assert.ok(result.deleted>=1);
 assert.equal(mock.objects.has(expired.id),false);
 assert.equal(mock.objects.has(active.id),true);
 assert.equal(mock.objects.has(another.meta.id),true);
});

test("old claim receipts are retained while ciphertext exists and removed only after its removal and retention",async()=>{
 const now=Date.now(),t0=now-8*24*3600000,n=await drive.createPrivateNote({nonce,body,proof},t0);
 const claim=JSON.parse(mock.objects.get(n.id).bytes.toString()).claim;
 mock.controls.failNoteDelete=true;
 try{assert.ok(await drive.revealPrivateNote(n.id,proof,t0+100));}finally{mock.controls.failNoteDelete=false;}
 mock.objects.get(claim).meta.createdTime=new Date(t0+100).toISOString();
 await drive.cleanupPrivateNotes(now);assert.equal(mock.objects.has(claim),true);
 mock.objects.get(n.id).meta.createdTime=new Date(t0).toISOString();
 await drive.cleanupPrivateNotes(now);assert.equal(mock.objects.has(n.id),false);assert.equal(mock.objects.has(claim),false);
});
