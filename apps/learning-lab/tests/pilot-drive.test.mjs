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


test("formal historical sessions preserve separate originals, exact derivative and explicit permission",async()=>{
 const {beginHistoricalAsset,historicalUploadStatus,historicalUploadChunk,historicalAudio,listHistory,publishHistory,validateHistoryMedia}=await import("../src/lib/pilot-drive.ts");
 const {formalM4a,formalPart1,formalPart2,formalCombined}=await import("./fixtures/history-media.mjs");
 const auth="Synthetic fixture consent for recording and private storage";
 const b=formalM4a(),a=formalPart1(),c=formalPart2(),d=formalCombined();
 assert.ok(validateHistoryMedia(b,"audio/mp4")>0);assert.ok(validateHistoryMedia(a,"audio/mpeg")>0);
 assert.throws(()=>validateHistoryMedia(Buffer.from("ID3bad"),"audio/mpeg"),/MP3/);
 assert.throws(()=>validateHistoryMedia(Buffer.alloc(32),"audio/mp4"),/M4A/);
 const make=(seq,slot,bytes,mime)=>({studentId,draftId:randomUUID(),sequence:seq,slot,mimeType:mime,sizeBytes:bytes.length,sha256:sha(bytes),authorizationReference:auth,recording:true,storage:true});
 const i=make(1,"original-1",b,"audio/mp4");
 await assert.rejects(beginHistoricalAsset({...i,storage:false}),/autorización/);
 const started=await beginHistoricalAsset(i);assert.equal(started.done,false);
 await assert.rejects(practiceUploadStatus(started.token,studentId),/válida/);
 await assert.rejects(historicalUploadStatus(started.token,otherId),/válida/);
 const first=await historicalUploadChunk(started.token,studentId,0,b);assert.equal(first.asset.sha256,sha(b));
 assert.equal((await historicalAudio(first.asset.id,studentId,null)).status,404);
 assert.equal((await listHistory(studentId)).length,0);
 const replay=await beginHistoricalAsset({...i,draftId:randomUUID()});assert.equal(replay.asset.id,first.asset.id);
 const sessionInput=(sequence,assets)=>({sequence,title:"Fixture formal session "+sequence,recordedAt:null,authorizationReference:auth,recording:true,storage:true,assets:assets.map((x,i)=>({...x,name:"synthetic-"+i+(x.mimeType==="audio/mp4"?".m4a":".mp3")}))});
 const f1=sessionInput(1,[first.asset]);const s1=await publishHistory(studentId,f1);
 assert.equal(s1.recordedAt,null);assert.equal(s1.proof.method,"original-preserved");assert.equal(s1.authorizationReference,undefined);
 assert.equal((await publishHistory(studentId,f1)).id,s1.id);
 await assert.rejects(publishHistory(studentId,{...f1,title:"Replacement"}),/no se puede modificar/);
 assert.equal((await historicalAudio(first.asset.id,otherId,null)).status,404);
 assert.equal((await practiceAudio(first.asset.id,studentId,null)).status,404);
 const media=await historicalAudio(first.asset.id,studentId,"bytes=0-31");assert.equal(media.status,206);assert.deepEqual(Buffer.from(await media.arrayBuffer()),b.subarray(0,32));
 const uploaded=[];
 for(const [slot,bytes] of [["original-1",a],["original-2",c],["playback",d]]){const start=await beginHistoricalAsset(make(2,slot,bytes,"audio/mpeg"));uploaded.push((await historicalUploadChunk(start.token,studentId,0,bytes)).asset);}
 await assert.rejects(publishHistory(studentId,sessionInput(2,[uploaded[1],uploaded[0],uploaded[2]])),/Orden/);
 const s2=await publishHistory(studentId,sessionInput(2,uploaded));assert.equal(s2.proof.method,"exact-coded-mp3-frames");assert.ok(s2.proof.frameCount>0);
 assert.equal(s2.assets.length,3);assert.equal((await listHistory(studentId)).length,2);
 assert.deepEqual(await listHistory(otherId),[]);assert.equal((await listPractice(studentId)).length,1);
 const r=await historicalAudio(s2.assets[2].id,studentId,null);assert.equal(sha(Buffer.from(await r.arrayBuffer())),sha(d));
 mock.objects.get(s2.assets[2].id).meta.shared=true;
 await assert.rejects(listHistory(studentId),/privados|válido/);
 assert.equal((await historicalAudio(s2.assets[2].id,studentId,null)).status,404);
 mock.objects.get(s2.assets[2].id).meta.shared=false;
});
test("an unrelated derivative cannot establish a historical session",async()=>{
 const {beginHistoricalAsset,historicalUploadChunk,publishHistory,listHistory}=await import("../src/lib/pilot-drive.ts");
 const {formalPart1,formalPart2,formalCombined}=await import("./fixtures/history-media.mjs");
 const auth="Fixture prior permission";const assets=[];
 for(const [slot,b] of [["original-1",formalPart1()],["original-2",formalPart2()],["playback",formalPart1()]]){
  const start=await beginHistoricalAsset({studentId,draftId:randomUUID(),sequence:3,slot,mimeType:"audio/mpeg",sizeBytes:b.length,sha256:sha(b),authorizationReference:auth,recording:true,storage:true});
  const a=(await historicalUploadChunk(start.token,studentId,0,b)).asset;assets.push({...a,name:"fixture-"+slot+".mp3"});
 }
 await assert.rejects(publishHistory(studentId,{sequence:3,title:"Wrong derivative",recordedAt:null,authorizationReference:auth,recording:true,storage:true,assets}),/derivado/);
 assert.equal((await listHistory(studentId)).length,2);
 const corrected=formalCombined(),begun=await beginHistoricalAsset({studentId,draftId:randomUUID(),sequence:3,slot:"playback",mimeType:"audio/mpeg",sizeBytes:corrected.length,sha256:sha(corrected),authorizationReference:auth,recording:true,storage:true});
 const correctedAsset=(await historicalUploadChunk(begun.token,studentId,0,corrected)).asset;
 const s=await publishHistory(studentId,{sequence:3,title:"Corrected derivative",recordedAt:null,authorizationReference:auth,recording:true,storage:true,assets:[assets[0],assets[1],{...correctedAsset,name:"fixture-corrected.mp3"}]});
 assert.equal(s.proof.method,"exact-coded-mp3-frames");
 assert.equal((await listHistory(studentId)).length,3);
 await assert.rejects(beginHistoricalAsset({studentId,draftId:randomUUID(),sequence:3,slot:"playback",mimeType:"audio/mpeg",sizeBytes:formalPart1().length,sha256:sha(formalPart1()),authorizationReference:auth,recording:true,storage:true}),/no se reemplazan/);
});


test("historical feedback is manually reviewed, original-bound, private and immutable",async()=>{
 const {appendExchange,listExchanges,listHistory}=await import("../src/lib/pilot-drive.ts");
 const sessions=await listHistory(studentId),s=sessions[1],a=s.assets[0],derived=s.assets[2];
 const note={kind:"history-feedback",requestId:randomUUID(),sampleId:a.id,history:{sessionId:s.id,sequence:s.sequence,sha256:a.sha256,startMs:0,endMs:Math.min(100,a.durationMs),speaker:"student",attribution:"teacher-listened"},reviewed:true,observation:"Synthetic review of an original.",nextStep:"Try another independent example.",action:"continue"};
 const originalCount=(await listExchanges(studentId)).length;
 await assert.rejects(appendExchange(studentId,"student",note),/rol/);
 await assert.rejects(appendExchange(otherId,"owner",note),/no pertenece/);
 await assert.rejects(appendExchange(studentId,"owner",{...note,reviewed:false}),/inválido/);
 await assert.rejects(appendExchange(studentId,"owner",{...note,history:{...note.history,endMs:a.durationMs+1}}),/intervalo/);
 await assert.rejects(appendExchange(studentId,"owner",{...note,sampleId:derived.id,history:{...note.history,sha256:derived.sha256}}),/original/);
 await assert.rejects(appendExchange(studentId,"owner",{...note,history:{...note.history,sha256:"f".repeat(64)}}),/original/);
 await assert.rejects(appendExchange(studentId,"owner",{...note,history:{...note.history,speaker:"unknown",attribution:"unresolved"}}),/desempeño/);
 await assert.rejects(appendExchange(studentId,"owner",{...note,history:{...note.history,speaker:"teacher"}}),/desempeño/);
 assert.equal((await listExchanges(studentId)).length,originalCount);
 const saved=await appendExchange(studentId,"owner",note);
 assert.equal(saved.kind,"history-feedback");assert.deepEqual(saved.history,note.history);assert.equal(saved.reviewed,true);
 assert.equal(mock.objects.get(saved.id).meta.appProperties.abdfKind,"abdf-history-feedback-v1");
 const legacyNote=(await listExchanges(studentId)).find(x=>x.kind==="feedback");
 assert.equal(mock.objects.get(legacyNote.id).meta.appProperties.abdfKind,"abdf-exchange-v1");
 await assert.rejects(appendExchange(studentId,"owner",{kind:"feedback",requestId:note.requestId,sampleId:legacyNote.sampleId,observation:"Different type",nextStep:"Do not overwrite.",action:"continue"}),/otro contenido/);
 assert.deepEqual(await appendExchange(studentId,"owner",note),saved);
 await assert.rejects(appendExchange(studentId,"owner",{...note,nextStep:"Different text"}),/otro contenido/);
 const unresolved={...note,requestId:randomUUID(),history:{...note.history,speaker:"unknown",attribution:"unresolved"},action:"more-evidence"};
 const inquiry=await appendExchange(studentId,"owner",unresolved);assert.equal(inquiry.action,"more-evidence");
 const read=await listExchanges(studentId);assert.equal(read.length,originalCount+2);assert.ok(read.some(x=>x.id===saved.id));assert.ok(read.some(x=>x.kind==="word"));
 assert.deepEqual(await listExchanges(otherId),[]);
 mock.objects.get(a.id).meta.shared=true;
 await assert.rejects(listExchanges(studentId),/privados|válido/);
 mock.objects.get(a.id).meta.shared=false;
 assert.ok((await listExchanges(studentId)).some(x=>x.id===saved.id));
});
