import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {useMockDrive,studentId,otherId,wav,sha} from "./fixtures/mock-drive.mjs";
import {beginPractice,practiceUploadChunk,practiceUploadStatus,listPractice,practiceAudio,readPilotCredential,writePilotCredential,privateRoot,normalizeAudioMime,supportedAudioHeader,PILOT_CHUNK,NOTICE} from "../src/lib/pilot-drive.ts";
const mock=useMockDrive();
const init=(b,draftId=randomUUID(),changes={})=>({draftId,studentId,mimeType:"audio/wav",sizeBytes:b.length,sha256:sha(b),noticeVersion:NOTICE,recording:true,storage:true,...changes});
test("provider root must be private, and consent and MIME must be explicit",async()=>{
 assert.equal(await privateRoot(),mock.root.id);mock.root.shared=true;await assert.rejects(privateRoot(),/privada/);mock.root.shared=false;
 await assert.rejects(beginPractice(init(wav(),randomUUID(),{storage:false})),/consentimiento/);
 await assert.rejects(beginPractice(init(wav(),randomUUID(),{mimeType:"text/html"})),/consentimiento/);
 assert.equal(normalizeAudioMime("audio/webm;codecs=opus"),"audio/webm");assert.equal(normalizeAudioMime("text/html"),null);
});
test("capture, encrypted ticket, resumable chunk, receipt and both read paths",async()=>{
 const b=wav(650000),body=init(b);
 const started=await beginPractice(body);assert.equal(started.done,false);assert.ok(started.token);assert.ok(!started.token.includes("https"));assert.equal(Buffer.from(started.token,"base64url").includes(Buffer.from("https")),false);
 await assert.rejects(practiceUploadStatus(started.token,otherId),/válida/);
 await assert.rejects(practiceUploadStatus(started.token+"A",studentId),/válida/);
 const part=await practiceUploadChunk(started.token,studentId,0,b.subarray(0,PILOT_CHUNK));assert.equal(part.nextOffset,PILOT_CHUNK);
 assert.equal((await listPractice(studentId)).length,0);
 const status=await practiceUploadStatus(started.token,studentId);assert.equal(status.nextOffset,PILOT_CHUNK);
 const done=await practiceUploadChunk(started.token,studentId,PILOT_CHUNK,b.subarray(PILOT_CHUNK));assert.equal(done.done,true);assert.equal(done.sample.sha256,sha(b));assert.equal(done.sample.sizeBytes,b.length);
 const replay=await practiceUploadStatus(started.token,studentId);assert.deepEqual(replay.sample,done.sample);
 const repeated=await beginPractice(body);assert.deepEqual(repeated.sample,done.sample);
 const listed=await listPractice(studentId);assert.equal(listed.length,1);assert.equal(listed[0].id,done.sample.id);
 assert.deepEqual(await listPractice(otherId),[]);
 const denied=await practiceAudio(done.sample.id,otherId,null);assert.equal(denied.status,404);
 const read=await practiceAudio(done.sample.id,studentId,null);assert.equal(read.status,200);assert.equal(read.headers.get("cache-control"),"private, no-store");assert.equal(sha(Buffer.from(await read.arrayBuffer())),sha(b));
 const range=await practiceAudio(done.sample.id,studentId,"bytes=0-43");assert.equal(range.status,206);assert.deepEqual(Buffer.from(await range.arrayBuffer()),b.subarray(0,44));
});
test("corrupted and mislabeled files are never published; invalid range and privacy changes fail closed",async()=>{
 const b=wav(1000),start=await beginPractice(init(b));
 await assert.rejects(practiceUploadChunk(start.token,studentId,1,b.subarray(1)),/Bloque/);
 const corrupted=Buffer.from(b);corrupted[50]^=1;
 await assert.rejects(practiceUploadChunk(start.token,studentId,0,corrupted),/integridad/);
 assert.equal((await listPractice(studentId)).length,1);
 const fake=Buffer.alloc(40,65);assert.equal(supportedAudioHeader(fake,"audio/wav"),false);
 const other=await beginPractice(init(fake));
 await assert.rejects(practiceUploadChunk(other.token,studentId,0,fake),/integridad/);
 const saved=(await listPractice(studentId))[0];mock.objects.get(saved.id).meta.shared=true;
 assert.equal((await practiceAudio(saved.id,studentId,null)).status,404);
 await assert.rejects(listPractice(studentId),/privados/);
 mock.objects.get(saved.id).meta.shared=false;
});
test("credentials are independent, private and round-trip with revision changes",async()=>{
 assert.equal(await readPilotCredential("student"),null);
 const s={role:"student",studentId,username:"fixture-student",passwordHash:"fixture-only-hash",forcePasswordChange:true};
 const t={username:"fixture-owner",email:"",passwordHash:"fixture-only-owner",forcePasswordChange:true};
 await writePilotCredential("student",s);await writePilotCredential("owner",t);
 assert.deepEqual(await readPilotCredential("student"),s);assert.deepEqual(await readPilotCredential("owner"),t);
 const next={...s,passwordHash:"fixture-rotated-hash",forcePasswordChange:false};await writePilotCredential("student",next);assert.deepEqual(await readPilotCredential("student"),next);
 assert.deepEqual(await readPilotCredential("owner"),t);
});


test("pedagogical exchange is private, sample-bound, role-separated and idempotent",async()=>{
 const {appendExchange,listExchanges}=await import("../src/lib/pilot-drive.ts");
 const sample=(await listPractice(studentId))[0];
 const word={kind:"word",requestId:randomUUID(),sampleId:sample.id,word:"  well  ",context:"I wanted to say the place."};
 assert.deepEqual(await listExchanges(studentId),[]);
 const saved=await appendExchange(studentId,"student",word);assert.equal(saved.word,"well");
 assert.deepEqual(await appendExchange(studentId,"student",word),saved);
 await assert.rejects(appendExchange(studentId,"student",{...word,word:"water"}),/otro contenido/);
 await assert.rejects(appendExchange(otherId,"student",word),/no pertenece/);
 await assert.rejects(appendExchange(studentId,"owner",word),/rol/);
 const note={kind:"feedback",requestId:randomUUID(),sampleId:sample.id,observation:"Evidence reviewed.",nextStep:"Retell with the word pozo.",action:"continue"};
 await assert.rejects(appendExchange(studentId,"student",note),/rol/);
 const feedback=await appendExchange(studentId,"owner",note);assert.equal(feedback.sampleId,sample.id);
 assert.equal((await listExchanges(studentId)).length,2);assert.deepEqual(await listExchanges(otherId),[]);
 mock.objects.get(feedback.id).bytes[0]^=1;
 await assert.rejects(listExchanges(studentId),/Integridad/);
 mock.objects.get(feedback.id).bytes[0]^=1;
 mock.objects.get(feedback.id).meta.shared=true;
 await assert.rejects(listExchanges(studentId),/privados/);
 mock.objects.get(feedback.id).meta.shared=false;
});
