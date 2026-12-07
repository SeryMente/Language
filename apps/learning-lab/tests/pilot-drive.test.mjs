import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {useMockDrive,studentId,otherId,wav,sha} from "./fixtures/mock-drive.mjs";
import {beginPractice,practiceUploadChunk,practiceUploadStatus,listPractice,practiceAudio,readPilotCredential,writePilotCredential,privateRoot,normalizeAudioMime,supportedAudioHeader,PILOT_CHUNK,NOTICE} from "../src/lib/pilot-drive.ts";
const mock=useMockDrive();
delete process.env.ABDF_D02_ATOMIC_ANCHOR_JSON;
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
test("self-consistent truncated WAVE containers never commit; valid padded metadata survives",async()=>{
 const original=wav(1000),headerOnly=Buffer.from(original.subarray(0,12)),truncated=Buffer.from(original.subarray(0,original.length-1));
 const badChunk=Buffer.from(original);badChunk.writeUInt32LE(0xffffffff,40);
 const noData=Buffer.from(original);noData.write("JUNK",36,"ascii");
 const emptyData=Buffer.from(original.subarray(0,44));emptyData.writeUInt32LE(36,4);emptyData.writeUInt32LE(0,40);
 const before=await listPractice(studentId);
 for(const bytes of [headerOnly,truncated,badChunk,noData,emptyData]){
  assert.equal(supportedAudioHeader(bytes,"audio/wav"),true);
  const ticket=await beginPractice(init(bytes));
  await assert.rejects(practiceUploadChunk(ticket.token,studentId,0,bytes),/integridad del contenedor WAV/);
  await assert.rejects(practiceUploadStatus(ticket.token,studentId),/integridad del contenedor WAV/);
 }
 assert.deepEqual(await listPractice(studentId),before);
 // A legitimate odd-length JUNK metadata chunk plus RIFF padding must not
 // require the stricter D02 duration gate or change the original bytes.
 const junk=Buffer.alloc(12);junk.write("JUNK",0,"ascii");junk.writeUInt32LE(3,4);junk.set([1,2,3],8);
 const augmented=Buffer.concat([original.subarray(0,12),junk,original.subarray(12)]);augmented.writeUInt32LE(augmented.length-8,4);
 const isolated=randomUUID(),ticket=await beginPractice(init(augmented,randomUUID(),{studentId:isolated,mimeType:"audio/x-wav"}));
 const saved=(await practiceUploadChunk(ticket.token,isolated,0,augmented)).sample;
 assert.equal(saved.sha256,sha(augmented));assert.equal(saved.mimeType,"audio/x-wav");
 assert.deepEqual(Buffer.from(await(await practiceAudio(saved.id,isolated,null)).arrayBuffer()),augmented);
});
test("practice receipts and catalog reject mismatched provider identity or MIME",async()=>{
 const bytes=wav(2400),scope=randomUUID(),body=init(bytes,randomUUID(),{studentId:scope}),prior=globalThis.fetch;
 const ticket=await beginPractice(body);
 try{
  globalThis.fetch=async(input,opts={})=>{
   const r=await prior(input,opts);
   if(opts.method==="PATCH"&&r.ok&&JSON.parse(opts.body).appProperties?.abdfKind==="abdf-practice-v1"){
    const m=await r.json();return Response.json({...m,mimeType:"audio/mpeg",appProperties:{...m.appProperties,studentId:otherId}});
   }
   return r;
  };
  await assert.rejects(practiceUploadChunk(ticket.token,scope,0,bytes),/no corresponde/);
 }finally{globalThis.fetch=prior;}
 const saved=(await practiceUploadStatus(ticket.token,scope)).sample;
 assert.equal(saved.studentId,scope);assert.equal(saved.mimeType,"audio/wav");assert.equal(saved.sha256,sha(bytes));
 assert.deepEqual((await beginPractice(body)).sample,saved);
 const before=await listPractice(studentId);
 try{
  globalThis.fetch=async(input,opts={})=>{
   const r=await prior(input,opts),u=new URL(typeof input==="string"?input:input.url);
   if((!opts.method||opts.method==="GET")&&u.pathname==="/drive/v3/files"&&(u.searchParams.get("q")||"").includes("abdf-practice-v1"))return Response.json({files:[mock.objects.get(saved.id).meta]});
   return r;
  };
  await assert.rejects(listPractice(studentId),/no pertenece/);
  await assert.rejects(beginPractice({...body,studentId}),/no corresponde/);
 }finally{globalThis.fetch=prior;}
 assert.deepEqual(await listPractice(studentId),before);
 assert.deepEqual(await listPractice(scope),[saved]);
 assert.equal((await practiceAudio(saved.id,studentId,null)).status,404);
 assert.deepEqual(Buffer.from(await(await practiceAudio(saved.id,scope,null)).arrayBuffer()),bytes);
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
test("historical receipts reject altered scope and duration, preserve exact authorized retry",async()=>{
 const {beginHistoricalAsset,historicalUploadChunk,historicalUploadStatus,publishHistory,listHistory,historicalAudio}=await import("../src/lib/pilot-drive.ts");
 const {formalM4a}=await import("./fixtures/history-media.mjs");
 const scope=randomUUID(),bytes=formalM4a(),input={studentId:scope,draftId:randomUUID(),sequence:43,slot:"original-1",mimeType:"audio/mp4",sizeBytes:bytes.length,sha256:sha(bytes),authorizationReference:"Synthetic exact permission",recording:true,storage:true};
 const prior=globalThis.fetch,t=await beginHistoricalAsset(input);
 try{
  globalThis.fetch=async(u,opts={})=>{const res=await prior(u,opts);if(opts.method==="PATCH"&&res.ok&&JSON.parse(opts.body).appProperties?.abdfKind==="abdf-history-media-v1"){const m=await res.json();return Response.json({...m,appProperties:{...m.appProperties,authorizationHash:"0".repeat(64)}});}return res;};
  await assert.rejects(historicalUploadChunk(t.token,scope,0,bytes),/no corresponde/);
 }finally{globalThis.fetch=prior;}
 const saved=(await historicalUploadStatus(t.token,scope)).asset;
 assert.equal(saved.sequence,input.sequence);assert.equal(saved.sha256,input.sha256);
 assert.deepEqual((await beginHistoricalAsset({...input,draftId:randomUUID()})).asset,saved);
 const wrap=mutate=>async(u,opts={})=>{const res=await prior(u,opts),url=new URL(typeof u==="string"?u:u.url);if((!opts.method||opts.method==="GET")&&res.ok&&url.pathname==="/drive/v3/files"&&(url.searchParams.get("q")||"").includes("abdf-history-media-v1"))return Response.json({files:[mutate(structuredClone(mock.objects.get(saved.id).meta))]});return res;};
 for(const mutate of [m=>({...m,appProperties:{...m.appProperties,sequence:"44"}}),m=>({...m,appProperties:{...m.appProperties,slot:"original-2"}}),m=>({...m,appProperties:{...m.appProperties,authorizationHash:"1".repeat(64)}})]){
  try{globalThis.fetch=wrap(mutate);await assert.rejects(beginHistoricalAsset(input),/no corresponde/);}finally{globalThis.fetch=prior;}
 }
 const session={sequence:input.sequence,title:"Synthetic historical receipt",recordedAt:null,authorizationReference:input.authorizationReference,recording:true,storage:true,assets:[{...saved,name:"synthetic.m4a"}]};
 try{
  globalThis.fetch=async(u,opts={})=>{const res=await prior(u,opts),url=new URL(typeof u==="string"?u:u.url);if((!opts.method||opts.method==="GET")&&res.ok&&url.pathname.endsWith("/files/"+saved.id)&&!url.searchParams.has("alt")){const m=await res.json();return Response.json({...m,id:"fixture_wrong_identity"});}return res;};
  await assert.rejects(publishHistory(scope,session),/no coinciden/);
 }finally{globalThis.fetch=prior;}
 assert.deepEqual(await listHistory(scope),[]);
 const manifest=await publishHistory(scope,session);assert.deepEqual(await listHistory(scope),[manifest]);
 assert.equal((await historicalAudio(saved.id,studentId,null)).status,404);
 assert.deepEqual(Buffer.from(await(await historicalAudio(saved.id,scope,null)).arrayBuffer()),bytes);
 const scope2=randomUUID(),t2=await beginHistoricalAsset({...input,studentId:scope2,draftId:randomUUID()});
 try{
  globalThis.fetch=async(u,opts={})=>{const res=await prior(u,opts);if(opts.method==="PATCH"&&res.ok&&JSON.parse(opts.body).appProperties?.abdfKind==="abdf-history-media-v1"){const m=await res.json();return Response.json({...m,appProperties:{...m.appProperties,durationMs:String(Number(m.appProperties.durationMs)+1)}});}return res;};
  await assert.rejects(historicalUploadChunk(t2.token,scope2,0,bytes),/Duración histórica no coincide/);
 }finally{globalThis.fetch=prior;}
 assert.equal((await historicalUploadStatus(t2.token,scope2)).asset.durationMs,saved.durationMs);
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


test("learning goals retain original proposals, exact agreements and immutable published versions",async()=>{
 const {appendGoal,listGoals}=await import("../src/lib/pilot-drive.ts");
 const blank={original:"I want to tell clear stories.",task:"",behavior:"",context:"",evidence:"",comparison:"",criterion:""};
 const content={targetLanguage:"Spanish",supportLanguage:"English",objectives:[{...blank,task:"Retell a new story.",behavior:"Listener identifies participants.",context:"Independent spoken narrative.",evidence:"Reviewed audio with attributed speaker.",comparison:"Same task and permitted help.",criterion:"Listener identifies who did what."}]};
 const initial={kind:"proposal",requestId:randomUUID(),baseId:null,derivedFrom:null,content:{...content,objectives:[blank]}};
 assert.equal((await listGoals(studentId)).current,null);
 const studentProposal=await appendGoal(studentId,"student",initial);
 assert.equal(studentProposal.event.actor,"student");assert.equal(studentProposal.state.current,null);
 assert.deepEqual((await appendGoal(studentId,"student",initial)).event,studentProposal.event);
 await assert.rejects(appendGoal(studentId,"owner",initial),/otro contenido/);
 await assert.rejects(appendGoal(studentId,"student",{kind:"agreement",requestId:randomUUID(),proposalId:studentProposal.event.id}),/Completa/);
 const revised={kind:"proposal",requestId:randomUUID(),baseId:null,derivedFrom:studentProposal.event.id,content};
 await assert.rejects(appendGoal(otherId,"owner",revised),/procedencia/);
 const p=await appendGoal(studentId,"owner",revised);assert.equal(p.state.current,null);
 const agree={kind:"agreement",requestId:randomUUID(),proposalId:p.event.id};
 await assert.rejects(appendGoal(studentId,"owner",agree),/rol/);
 const a=await appendGoal(studentId,"student",agree);assert.equal(a.state.current,null);
 const publication={kind:"publication",requestId:randomUUID(),proposalId:p.event.id,baseId:null,agreementId:a.event.id,agreementReference:""};
 await assert.rejects(appendGoal(studentId,"student",publication),/rol/);
 await assert.rejects(appendGoal(studentId,"owner",{...publication,proposalId:studentProposal.event.id}),/Completa/);
 await assert.rejects(appendGoal(studentId,"owner",{...publication,agreementId:"not_real_agreement"}),/acuerdo/);
 await assert.rejects(appendGoal(studentId,"owner",{...publication,agreementId:null}),/acuerdo/);
 const v1=await appendGoal(studentId,"owner",publication);
 assert.equal(v1.state.current.version,1);assert.deepEqual(v1.state.current.proposal.content,content);
 assert.equal(v1.state.current.agreement.id,a.event.id);
 assert.equal((await appendGoal(studentId,"owner",publication)).event.id,v1.event.id);
 await assert.rejects(appendGoal(studentId,"owner",{...revised,requestId:randomUUID()}),/vigente/);
 const next={kind:"proposal",requestId:randomUUID(),baseId:v1.event.id,derivedFrom:null,content:{...content,objectives:[{...content.objectives[0],criterion:"Listener retells the sequence."}]}};
 const p2=await appendGoal(studentId,"student",next);
 assert.equal(p2.state.current.version,1);
 assert.equal(p2.state.current.proposal.content.objectives[0].criterion,content.objectives[0].criterion);
 const v2=await appendGoal(studentId,"owner",{kind:"publication",requestId:randomUUID(),proposalId:p2.event.id,baseId:v1.event.id,agreementId:null,agreementReference:"Fixture documented prior agreement."});
 assert.equal(v2.state.current.version,2);assert.equal(v2.state.versions.length,2);
 assert.deepEqual(v2.state.versions[0].proposal.content,content);
 assert.equal(v2.state.current.proposal.derivedFrom,null);assert.equal(v2.state.current.agreement,null);
 assert.equal((await listGoals(otherId)).current,null);
 assert.equal(mock.objects.get(v2.event.id).meta.appProperties.abdfKind,"abdf-goals-v1");
 mock.objects.get(p.event.id).bytes[0]^=1;
 await assert.rejects(listGoals(studentId),/Integridad/);
 mock.objects.get(p.event.id).bytes[0]^=1;
 mock.objects.get(p.event.id).meta.shared=true;
 await assert.rejects(listGoals(studentId),/privados/);
 mock.objects.get(p.event.id).meta.shared=false;
 assert.equal((await listGoals(studentId)).current.version,2);
});


test("D02 private review binds published objectives and verified historical originals, records immutable corrections and reproducible runs",async()=>{
 const {appendD02,listD02,listGoals,listHistory,reserveD02Anchor}=await import("../src/lib/pilot-drive.ts");
 const {replayD02,normalizeD02,prepareD02}=await import("../src/lib/d02-review.mjs");
 const goal=(await listGoals(studentId)).current;
 const sessions=await listHistory(studentId),original=sessions[0].assets[0],derivative=sessions[1].assets[2];
 let s=await listD02(studentId);
 assert.equal(s.goal.id,goal.publication.id);assert.equal(s.rubric,null);
 assert.equal(s.sources.length,5);assert.ok(!s.sources.some(a=>a.id===derivative.id));
 const base=(kind,patch={})=>({kind,goalId:s.goal.id,expectedHead:s.head,requestId:randomUUID(),confirm:true,...patch});
 const areas=[{id:"narrative-area",goalIndex:0,criterion:"Synthetic specific observable criterion",exercise:"Synthetic new story",relevance:2,practiceUtility:1}];
 const rubricReq=base("rubric",{baseId:null,areas});

 assert.equal(s.writeMode,"anchor-required");
 await assert.rejects(appendD02(studentId,rubricReq),/ancla/);
 const legacyId="fixture_d02_legacy_0001",legacyReq=normalizeD02({...rubricReq,kind:"rubric-draft",requestId:randomUUID()});
 const legacyPayload=prepareD02(legacyReq,s),legacyBytes=Buffer.from(JSON.stringify({actor:"owner",request:legacyReq,payload:legacyPayload})),legacyHash=sha(legacyBytes);
 mock.objects.set(legacyId,{bytes:legacyBytes,meta:{id:legacyId,name:legacyId,mimeType:"application/json",size:String(legacyBytes.length),parents:[mock.root.id],shared:false,trashed:false,createdTime:"2026-12-01T00:00:00.000Z",sha256Checksum:legacyHash,permissions:[{type:"user",role:"owner"}],appProperties:{abdfKind:"abdf-d02-review-v1",studentId,requestId:legacyReq.requestId,actor:"owner",recordKind:legacyReq.kind,sha256:legacyHash}}});
 s=await listD02(studentId);assert.equal(s.drafts[0].id,legacyId);
 assert.equal(s.writeMode,"anchor-required");
 await assert.rejects(reserveD02Anchor(studentId,rubricReq.expectedHead),/cambiado/);
 const anchor=await reserveD02Anchor(studentId,s.head);
 assert.equal(anchor.legacyHead,s.head);assert.equal(anchor.legacyDigest,sha(Buffer.from(JSON.stringify([[legacyId,legacyHash]]))));
 assert.equal(anchor.scopeSha256,sha(Buffer.from(JSON.stringify(["abdf-d02-atomic-v2",mock.root.id,studentId]))));assert.ok(!("rootId" in anchor)&&!("studentId" in anchor));
 assert.ok(!mock.objects.has(anchor.firstSlot));
 process.env.ABDF_D02_ATOMIC_ANCHOR_JSON=JSON.stringify(anchor);
 await assert.rejects(reserveD02Anchor(studentId,s.head),/existente/);
 s=await listD02(studentId);assert.equal(s.writeMode,"atomic-v2");
 rubricReq.expectedHead=s.head;

 await assert.rejects(appendD02(studentId,{...rubricReq,goalId:"unpublished-goal"}),/objetivo publicado/);
 await assert.rejects(appendD02(studentId,{...rubricReq,areas:[{...areas[0],goalIndex:5}]}),/objetivo aprobado/);
 await assert.rejects(appendD02(otherId,rubricReq),/expediente cambió|objetivo publicado/);
 const r=await appendD02(studentId,rubricReq);s=r.state;assert.equal(s.rubric.payload.version,1);
 assert.equal(s.rubric.payload.areas[0].approvedCriterion,goal.proposal.content.objectives[0].criterion);
 assert.equal((await appendD02(studentId,rubricReq)).event.id,r.event.id);
 await assert.rejects(appendD02(studentId,{...rubricReq,areas:[{...areas[0],exercise:"Changed"}]}),/otro contenido/);
 await assert.rejects(appendD02(studentId,{...rubricReq,requestId:randomUUID()}),/expediente cambió/);
 const observation=base("observation",{rubricId:r.event.id,logicalId:randomUUID(),baseId:null,sourceId:original.id,areaId:areas[0].id,productionId:"synthetic-production-1",order:1,startMs:0,endMs:Math.min(100,original.durationMs),taskClass:"narrative",context:"synthetic comparative context",modality:"oral",comparisonKey:"narrative-fixture",language:goal.proposal.content.targetLanguage,help:"none",speaker:"student",attribution:"teacher-reviewed",quality:"adequate",coverage:"complete",opportunity:"eligible",outcome:"difficulty",independent:true,impact:2,reason:"Synthetic teacher review",listened:true});
 await assert.rejects(appendD02(studentId,{...observation,sourceId:derivative.id}),/original histórico/);
 await assert.rejects(appendD02(studentId,{...observation,endMs:original.durationMs+1}),/original histórico/);
 await assert.rejects(appendD02(studentId,{...observation,speaker:"unknown"}),/no elegible/);
 await assert.rejects(appendD02(studentId,{...observation,coverage:"partial"}),/no elegible/);
 await assert.rejects(appendD02(studentId,{...observation,listened:false}),/escucha/);
 const saved=await appendD02(studentId,{...observation,sourceSha256:"f".repeat(64),sessionId:"fake-session",reviewedBy:"student"});
 s=saved.state;assert.equal(saved.event.payload.sourceSha256,original.sha256);assert.equal(saved.event.payload.sessionId,sessions[0].id);assert.equal(saved.event.payload.reviewedBy,"owner");assert.equal(s.observations.length,1);
 const run1=await appendD02(studentId,base("run",{rubricId:r.event.id}));s=run1.state;
 assert.equal(run1.event.payload.result.measurements[0].denominator,1);assert.equal(run1.event.payload.result.measurements[0].difficultyRate,1);
 assert.deepEqual(replayD02(run1.event.payload),run1.event.payload.result);
 const correction=base("observation",{...observation,requestId:randomUUID(),expectedHead:s.head,baseId:saved.event.id,outcome:"success",reason:"Synthetic reviewed correction"});
 const corrected=await appendD02(studentId,correction);s=corrected.state;
 assert.equal(s.observations.length,1);assert.equal(s.history.length,2);
 const run2=await appendD02(studentId,base("run",{rubricId:r.event.id}));s=run2.state;
 assert.equal(run2.event.payload.result.measurements[0].difficultyRate,0);
 assert.equal(s.runs[0].payload.result.measurements[0].difficultyRate,1);
 assert.equal((await listD02(otherId)).runs.length,0);
 assert.equal(mock.objects.get(run1.event.id).meta.appProperties.abdfKind,"abdf-d02-review-v1");
 mock.objects.get(run1.event.id).bytes[0]^=1;await assert.rejects(listD02(studentId),/Integridad/);mock.objects.get(run1.event.id).bytes[0]^=1;
 mock.objects.get(original.id).meta.shared=true;await assert.rejects(listD02(studentId),/privados|válido/);mock.objects.get(original.id).meta.shared=false;
 assert.equal((await listD02(studentId)).runs.length,2);
 const v2=await appendD02(studentId,base("rubric",{baseId:r.event.id,areas:[{...areas[0],criterion:"Revised synthetic criterion"}]}));
 assert.equal(v2.state.rubric.payload.version,2);assert.equal(v2.state.observations.length,0);assert.equal(v2.state.runs.length,2);
});


test("D02 private rubric draft, authenticated practice-source proof, intervention, transfer, retention, relapse and replay",async()=>{
 const {appendD02,listD02,listHistory}=await import("../src/lib/pilot-drive.ts");
 const {replayD02}=await import("../src/lib/d02-review.mjs");
 const {pcmWaveDuration}=await import("../src/lib/d02-practice-duration.mjs");
 let s=await listD02(studentId);
 const base=(kind,patch={})=>({kind,goalId:s.goal.id,expectedHead:s.head,requestId:randomUUID(),confirm:true,...patch});
 const persist=async(kind,patch)=>{const r=await appendD02(studentId,base(kind,patch));s=r.state;return r.event;};
 const oldRubric=s.rubric.id;
 const areas=[{id:"transfer-area",goalIndex:0,criterion:"Synthetic binary observation",exercise:"New independent synthetic task",relevance:2,practiceUtility:2}];
 const draft=await persist("rubric-draft",{baseId:oldRubric,areas});
 assert.equal(s.rubric.id,oldRubric);assert.equal(draft.payload.status,"draft-not-approved");assert.equal(s.drafts[0].id,draft.id);
 await assert.rejects(appendD02(studentId,base("rubric",{baseId:oldRubric,areas:[{...areas[0],criterion:"Different"}],draftId:draft.id})),/borrador/);
 const rb=await persist("rubric",{baseId:oldRubric,areas,draftId:draft.id});
 assert.equal(s.rubric.id,rb.id);assert.equal(s.rubric.payload.version,3);assert.equal(s.observations.length,0);
 const original=(await listHistory(studentId))[0].assets[0];
 const practice=(await listPractice(studentId))[0],bytes=mock.objects.get(practice.id).bytes;
 const verified=pcmWaveDuration(bytes);
 await assert.rejects(appendD02(studentId,base("practice-source",{sampleId:practice.id,recordedDate:"2026-02-30",sessionReason:"synthetic",reviewedSession:true})),/Fecha/);
 await assert.rejects(appendD02(studentId,base("practice-source",{sampleId:"not-a-sample",recordedDate:null,sessionReason:"synthetic",reviewedSession:true})),/no está disponible/);
 mock.objects.get(practice.id).bytes[50]^=1;
 await assert.rejects(appendD02(studentId,base("practice-source",{sampleId:practice.id,recordedDate:"2026-12-01",sessionReason:"synthetic",reviewedSession:true})),/Integridad/);
 mock.objects.get(practice.id).bytes[50]^=1;
 const sourceReq=base("practice-source",{sampleId:practice.id,recordedDate:"2026-12-01",sessionReason:"Synthetic recording date reviewed",reviewedSession:true,durationMs:9999999,sha256:"0".repeat(64)});
 const source=await appendD02(studentId,sourceReq);s=source.state;
 assert.equal(source.event.payload.durationMs,verified);assert.equal(source.event.payload.sha256,practice.sha256);assert.equal(source.event.payload.kind,"practice-original");
 assert.equal((await appendD02(studentId,sourceReq)).event.id,source.event.id);
 await assert.rejects(appendD02(studentId,base("practice-source",{sampleId:practice.id,recordedDate:"2026-12-02",sessionReason:"synthetic",reviewedSession:true})),/ya está acreditada/);
 const wav2=wav(3200),up=await beginPractice(init(wav2));
 const secondPractice=(await practiceUploadChunk(up.token,studentId,0,wav2)).sample;
 await persist("practice-source",{sampleId:secondPractice.id,recordedDate:"2026-12-02",sessionReason:"Second synthetic session, different day",reviewedSession:true});
 assert.ok(s.sources.some(x=>x.id===secondPractice.id&&x.sessionId==="practice-day-2026-12-02"));
 const unsupported=Buffer.from([0x1a,0x45,0xdf,0xa3,1,2,3,4,5,6,7,8,9,10,11,12]),up3=await beginPractice(init(unsupported,randomUUID(),{mimeType:"audio/webm"}));
 const thirdPractice=(await practiceUploadChunk(up3.token,studentId,0,unsupported)).sample;
 s=await listD02(studentId);
 await assert.rejects(appendD02(studentId,base("practice-source",{sampleId:thirdPractice.id,recordedDate:null,sessionReason:"Synthetic unsupported fixture",reviewedSession:true})),/Duración estructural/);
 assert.ok(!(await listD02(studentId)).sources.some(x=>x.id===thirdPractice.id));
 const {ogg,chrome}=await import("./fixtures/opus-duration.mjs");
 for(const [data,mime,duration,method] of [[ogg,"audio/ogg",137,"ogg-opus-granule-packets-v1"],[chrome,"audio/webm",240,"webm-opus-packets-delay-v1"]]){
  const t=await beginPractice(init(data,randomUUID(),{mimeType:mime})),sample=(await practiceUploadChunk(t.token,studentId,0,data)).sample;
  s=await listD02(studentId);
  const e=await persist("practice-source",{sampleId:sample.id,recordedDate:"2026-12-02",sessionReason:"Synthetic encoded Opus reference",reviewedSession:true,durationMs:900000});
  assert.equal(e.payload.durationMs,duration);assert.equal(e.payload.durationMethod,method);assert.equal(e.payload.sha256,sample.sha256);
 }

 const ob=(patch={})=>({rubricId:rb.id,logicalId:randomUUID(),baseId:null,sourceId:original.id,areaId:areas[0].id,productionId:"base-production-1",order:1,startMs:0,endMs:10,taskClass:"narrative",context:"comparable",modality:"oral",comparisonKey:"transfer-fixture",language:s.goal.targetLanguage,help:"none",speaker:"student",attribution:"teacher-reviewed",quality:"adequate",coverage:"complete",opportunity:"eligible",outcome:"difficulty",independent:true,impact:2,reason:"Synthetic reviewed test",listened:true,phase:"base",interventionId:null,...patch});
 const b1=await persist("observation",ob());
 const one=await persist("run",{rubricId:rb.id});
 const c1=one.payload.result.candidates[0];
 const intervention=(runId,cohort,patch={})=>({rubricId:rb.id,runId,cohort,order:3,performedDate:"2026-12-01",strategy:"Synthetic strategy",exercise:"Synthetic exercised skill",newTask:"New comparable independent task",effort:"Synthetic observed practice effort",performed:true,...patch});
 await assert.rejects(appendD02(studentId,base("intervention",intervention(one.id,c1.cohort))),/corroborada/);
 await persist("observation",ob({productionId:"base-production-2",order:2,startMs:15,endMs:25}));
 const before=await persist("run",{rubricId:rb.id});
 const c=before.payload.result.candidates.find(c=>c.state==="corroborated");
 assert.ok(c);assert.equal(c.recurrence,2);
 await assert.rejects(appendD02(studentId,base("intervention",intervention(before.id,c.cohort,{order:2}))),/posterior/);
 await assert.rejects(appendD02(studentId,base("intervention",intervention(before.id,c.cohort,{performed:false}))),/realizada/);
 const act=await persist("intervention",intervention(before.id,c.cohort));
 assert.equal(act.payload.baselineResultSha256,before.payload.resultSha256);assert.equal(s.interventions.length,1);
 await assert.rejects(appendD02(studentId,base("observation",ob({logicalId:b1.request.logicalId,baseId:b1.id,outcome:"success"}))),/línea base/);
 const transfer=(patch={})=>ob({sourceId:practice.id,productionId:"new-production-1",order:4,startMs:0,endMs:20,phase:"new",interventionId:act.id,outcome:"success",...patch});
 await assert.rejects(appendD02(studentId,base("observation",transfer({order:3}))),/posterior/);
 await assert.rejects(appendD02(studentId,base("observation",transfer({help:"documented"}))),/comparable/);
 await persist("observation",transfer());
 await persist("observation",transfer({productionId:"new-production-2",order:5,startMs:30,endMs:50}));
 const provisional=await persist("run",{rubricId:rb.id});
 assert.equal(provisional.payload.result.candidates.find(x=>x.cohort===c.cohort).state,"provisional-resolution");
 await persist("observation",transfer({productionId:"same-day-followup",order:6,startMs:60,endMs:80,phase:"followup"}));
 const sameDay=await persist("run",{rubricId:rb.id});assert.equal(sameDay.payload.result.candidates.find(x=>x.cohort===c.cohort).state,"provisional-resolution");
 await persist("observation",transfer({sourceId:secondPractice.id,productionId:"retention-production",order:7,startMs:0,endMs:20,phase:"followup"}));
 const retained=await persist("run",{rubricId:rb.id});assert.equal(retained.payload.result.candidates.find(x=>x.cohort===c.cohort).state,"retention-observed");
 await persist("observation",transfer({sourceId:secondPractice.id,productionId:"relapse-production",order:8,startMs:30,endMs:50,phase:"followup",outcome:"difficulty"}));
 const reopened=await persist("run",{rubricId:rb.id});assert.equal(reopened.payload.result.candidates.find(x=>x.cohort===c.cohort).state,"reopened");
 await persist("observation",transfer({sourceId:secondPractice.id,productionId:"second-relapse-production",order:9,startMs:60,endMs:80,phase:"followup",outcome:"difficulty"}));
 const reopenedAgain=await persist("run",{rubricId:rb.id});assert.equal(reopenedAgain.payload.result.candidates.find(x=>x.cohort===c.cohort).state,"reopened");
 const nextIntervention=await persist("intervention",intervention(reopenedAgain.id,c.cohort,{order:10,performedDate:"2026-12-03"}));assert.equal(nextIntervention.payload.baselineResultSha256,reopenedAgain.payload.resultSha256);
 assert.deepEqual(replayD02(retained.payload),retained.payload.result);
 assert.deepEqual(replayD02(before.payload),before.payload.result);
 assert.equal((await listD02(otherId)).interventions.length,0);
 const actual=await listD02(studentId);assert.equal(actual.interventions[0].payload.effort,"Synthetic observed practice effort");assert.equal(actual.runs.at(-1).payload.resultSha256,reopenedAgain.payload.resultSha256);assert.equal(actual.interventions.length,2);
 const bad=Buffer.from(bytes);bad.writeUInt32LE(123,4);assert.throws(()=>pcmWaveDuration(bad),/incompleto/);
});

test("D02 atomic slot: competing writers, identical replay, failures, stale index and historical prefix",async()=>{
 const {appendD02,listD02,reserveD02Anchor}=await import("../src/lib/pilot-drive.ts");
 const secondWorker=await import("../src/lib/pilot-drive.ts?second-worker");
 const originalConfig=process.env.ABDF_D02_ATOMIC_ANCHOR_JSON;
 const anchor=JSON.parse(originalConfig);
 const ledger=()=>[...mock.objects.values()].filter(x=>x.meta.appProperties?.abdfKind==="abdf-d02-review-v1"&&x.meta.appProperties?.studentId===studentId);
 const base=async()=>{const s=await listD02(studentId);return{kind:"rubric-draft",requestId:randomUUID(),expectedHead:s.head,goalId:s.goal.id,baseId:s.rubric.id,confirm:true,areas:s.rubric.payload.areas.map(({approvedCriterion,...a})=>a)};};
 const gate=()=>{let arrived=0,release;const p=new Promise(r=>release=r);const timer=setTimeout(release,2000);mock.controls.beforeAtomicCreate=async()=>{arrived++;if(arrived===2){clearTimeout(timer);release();}await p;};return()=>{clearTimeout(timer);mock.controls.beforeAtomicCreate=null;assert.equal(arrived,2,"both requests reached provider create on the same old head");};};
 let r=await base(),other={...r,requestId:randomUUID()},n=ledger().length,stop=gate();
 let both=await Promise.allSettled([appendD02(studentId,r),secondWorker.appendD02(studentId,other)]);stop();
 assert.equal(both.filter(x=>x.status==="fulfilled").length,1);
 assert.match(String(both.find(x=>x.status==="rejected").reason),/ocupó|cambió/);
 assert.equal(ledger().length,n+1);let s=await listD02(studentId);assert.equal(s.writeMode,"atomic-v2");
 const win=both.find(x=>x.status==="fulfilled").value.event;assert.equal((await appendD02(studentId,win.request)).event.id,win.id);
 r=await base();n=ledger().length;stop=gate();both=await Promise.allSettled([appendD02(studentId,r),secondWorker.appendD02(studentId,r)]);stop();
 assert.ok(both.every(x=>x.status==="fulfilled"));assert.equal(both[0].value.event.id,both[1].value.event.id);assert.equal(ledger().length,n+1);
 r=await base();n=ledger().length;mock.controls.failAtomicBefore=true;
 await assert.rejects(appendD02(studentId,r),/Synthetic failure before commit/);assert.equal(ledger().length,n);assert.equal((await listD02(studentId)).head,r.expectedHead);
 const retried=await appendD02(studentId,r);assert.equal(ledger().length,n+1);
 r=await base();n=ledger().length;mock.controls.failAtomicAfter=true;
 const lost=await appendD02(studentId,r);assert.equal(ledger().length,n+1);assert.equal((await appendD02(studentId,r)).event.id,lost.event.id);
 mock.controls.hideAtomicFromList=true;
 try{assert.equal((await listD02(studentId)).head,lost.state.head);assert.equal((await appendD02(studentId,r)).event.id,lost.event.id);}
 finally{mock.controls.hideAtomicFromList=false;}
 delete process.env.ABDF_D02_ATOMIC_ANCHOR_JSON;
 try{await assert.rejects(listD02(studentId),/Falta el ancla/);}finally{process.env.ABDF_D02_ATOMIC_ANCHOR_JSON=originalConfig;}
 const legacy=mock.objects.get("fixture_d02_legacy_0001"),oldBytes=legacy.bytes,oldHash=legacy.meta.appProperties.sha256;
 const raw=JSON.parse(oldBytes.toString());raw.payload.areas[0].criterion="tampered legacy criterion";
 legacy.bytes=Buffer.from(JSON.stringify(raw));legacy.meta.appProperties.sha256=sha(legacy.bytes);legacy.meta.sha256Checksum=sha(legacy.bytes);legacy.meta.size=String(legacy.bytes.length);
 try{await assert.rejects(listD02(studentId),/prefijo histórico/);}finally{legacy.bytes=oldBytes;legacy.meta.appProperties.sha256=oldHash;legacy.meta.sha256Checksum=oldHash;legacy.meta.size=String(oldBytes.length);}
 const first=mock.objects.get(anchor.firstSlot),firstBytes=first.bytes,firstHash=first.meta.appProperties.sha256;
 const body=JSON.parse(firstBytes.toString());body.atomic.nextSlot=anchor.firstSlot;first.bytes=Buffer.from(JSON.stringify(body));first.meta.appProperties.sha256=sha(first.bytes);first.meta.sha256Checksum=sha(first.bytes);first.meta.size=String(first.bytes.length);
 try{await assert.rejects(listD02(studentId),/Sucesor reservado/);}finally{first.bytes=firstBytes;first.meta.appProperties.sha256=firstHash;first.meta.sha256Checksum=firstHash;first.meta.size=String(firstBytes.length);}
 const before=ledger().length;
 const src=mock.objects.get(win.id);mock.objects.set("fixture_d02_unlinked_123",{bytes:src.bytes,meta:{...src.meta,id:"fixture_d02_unlinked_123"}});
 try{await assert.rejects(listD02(studentId),/fuera de la cadena/);}finally{mock.objects.delete("fixture_d02_unlinked_123");}
 assert.equal(ledger().length,before);assert.equal((await listD02(studentId)).head,lost.state.head);assert.ok(mock.objects.has(retried.event.id));
 await assert.rejects(reserveD02Anchor(studentId,lost.state.head),/existente/);
});

test("pedagogical ledger: two writers, immutable prefix, exact retry and response loss",async()=>{
 const {appendGoal,listGoals,appendExchange,listExchanges,pedagogyView,inspectPedagogy,reservePedagogyAnchor}=await import("../src/lib/pilot-drive.ts");
 const worker=await import("../src/lib/pilot-drive.ts?pedagogy-second-worker");
 const oldConfig=process.env.ABDF_PEDAGOGY_ATOMIC_ANCHORS_JSON;
 const ids=()=>[...mock.objects.values()].filter(x=>["abdf-goals-v1","abdf-exchange-v1","abdf-history-feedback-v1"].includes(x.meta.appProperties?.abdfKind)&&x.meta.appProperties?.studentId===studentId);
 const gate=()=>{let arrived=0,release;const p=new Promise(r=>release=r),timer=setTimeout(release,2000);mock.controls.beforeAtomicCreate=async()=>{arrived++;if(arrived===2){clearTimeout(timer);release();}await p;};return()=>{clearTimeout(timer);mock.controls.beforeAtomicCreate=null;assert.equal(arrived,2);};};
 const state=await listGoals(studentId),content=state.current.proposal.content,baseId=state.current.publication.id;
 const p=await appendGoal(studentId,"owner",{kind:"proposal",requestId:randomUUID(),baseId,derivedFrom:null,content});
 const agree={kind:"agreement",requestId:randomUUID(),proposalId:p.event.id};
 const reject={kind:"rejection",requestId:randomUUID(),proposalId:p.event.id,reason:"Synthetic different decision"};
 let n=ids().length,stop=gate(),both=await Promise.allSettled([appendGoal(studentId,"student",agree),worker.appendGoal(studentId,"owner",reject)]);stop();
 assert.equal(both.filter(x=>x.status==="fulfilled").length,1);assert.match(String(both.find(x=>x.status==="rejected").reason),/ocupó|cambió/);assert.equal(ids().length,n+1);
 const message={kind:"message",requestId:randomUUID(),text:"Synthetic same request"};
 n=ids().length;stop=gate();both=await Promise.allSettled([appendExchange(studentId,"owner",message),worker.appendExchange(studentId,"owner",message)]);stop();
 assert.ok(both.every(x=>x.status==="fulfilled"));assert.equal(both[0].value.id,both[1].value.id);assert.equal(ids().length,n+1);
 const msg={...message,requestId:randomUUID(),text:"Synthetic timeout"};
 mock.controls.failAtomicBefore=true;n=ids().length;
 await assert.rejects(appendExchange(studentId,"owner",msg),/Synthetic failure before commit/);assert.equal(ids().length,n);
 mock.controls.failAtomicAfter=true;
 const done=await appendExchange(studentId,"owner",msg);assert.equal(ids().length,n+1);
 mock.controls.hideAtomicFromList=true;
 try{assert.equal((await appendExchange(studentId,"owner",msg)).id,done.id);assert.ok((await listExchanges(studentId)).some(x=>x.id===done.id));assert.equal((await listGoals(studentId)).current.publication.id,baseId);}
 finally{mock.controls.hideAtomicFromList=false;}
 assert.ok(!("atomic" in done)&&!("recordSha256" in done));
 const projection=await inspectPedagogy(studentId);
 delete process.env.ABDF_PEDAGOGY_ATOMIC_ANCHORS_JSON;
 try{await assert.rejects(listGoals(studentId),/Falta el ancla/);}finally{process.env.ABDF_PEDAGOGY_ATOMIC_ANCHORS_JSON=oldConfig;}
 await assert.rejects(reservePedagogyAnchor(studentId,projection.legacyDigest),/Ancla existente/);
 const original=mock.objects.get(done.id),copyId="fixture_unlinked_pedagogy_01";mock.objects.set(copyId,{bytes:original.bytes,meta:{...original.meta,id:copyId}});
 try{await assert.rejects(listExchanges(studentId),/fuera de la cadena/);}finally{mock.objects.delete(copyId);}
 assert.equal((await inspectPedagogy(studentId)).head,projection.head);
 // A new unanchored assignment is readable, but never silently writes a legacy record.
 const extra="d6e5d8c6-1e13-422a-b196-21893ab76378";
 assert.equal((await inspectPedagogy(extra)).writeMode,"anchor-required");const view=await pedagogyView(extra);assert.equal(view.writeMode,"anchor-required");assert.deepEqual(Object.keys(view).sort(),["goals","items","writeMode"]);assert.deepEqual(view.items,[]);assert.equal(view.goals.current,null);assert.equal((await pedagogyView(studentId)).writeMode,"atomic-v2");
 await assert.rejects(appendGoal(extra,"owner",{kind:"proposal",requestId:randomUUID(),baseId:null,derivedFrom:null,content}),/falta ancla/);
 const empty=await inspectPedagogy(extra),anchor=await reservePedagogyAnchor(extra,empty.legacyDigest);
 process.env.ABDF_PEDAGOGY_ATOMIC_ANCHORS_JSON=JSON.stringify([...JSON.parse(oldConfig),anchor]);
 try{assert.equal((await appendGoal(extra,"owner",{kind:"proposal",requestId:randomUUID(),baseId:null,derivedFrom:null,content})).state.proposals.length,1);assert.equal((await inspectPedagogy(extra)).writeMode,"atomic-v2");}
 finally{process.env.ABDF_PEDAGOGY_ATOMIC_ANCHORS_JSON=oldConfig;}
});

test("combined D02 snapshot rereads when either reserved successor commits during its first collection",async()=>{
 const {appendD02,listD02,appendGoal,listGoals}=await import("../src/lib/pilot-drive.ts"),worker=await import("../src/lib/pilot-drive.ts?combined-cut-worker");
 const vacant=(kinds)=>{
  const records=[...mock.objects.values()].filter(x=>x.meta.appProperties?.studentId===studentId&&kinds.includes(x.meta.appProperties?.abdfKind)&&x.meta.appProperties.slotVersion==="2");
  const slots=records.map(x=>JSON.parse(x.bytes.toString()).atomic.nextSlot).filter(id=>!mock.objects.has(id));
  assert.equal(slots.length,1);return slots[0];
 };
 let before=await listD02(studentId),slot=vacant(["abdf-d02-review-v1"]),inserted;
 const request={kind:"rubric-draft",requestId:randomUUID(),expectedHead:before.head,goalId:before.goal.id,baseId:before.rubric.id,confirm:true,areas:before.rubric.payload.areas.map(({approvedCriterion,...a})=>a)};
 mock.controls.afterMissingMeta=async id=>{if(id!==slot)return;mock.controls.afterMissingMeta=null;inserted=await worker.appendD02(studentId,request);};
 let recovered;
 try{recovered=await listD02(studentId);}finally{mock.controls.afterMissingMeta=null;}
 assert.ok(inserted);assert.equal(recovered.head,inserted.state.head);assert.ok(recovered.drafts.some(e=>e.id===inserted.event.id));
 const goals=await listGoals(studentId),proposal=await appendGoal(studentId,"owner",{kind:"proposal",requestId:randomUUID(),baseId:goals.current.publication.id,derivedFrom:null,content:goals.current.proposal.content});
 const pub={kind:"publication",requestId:randomUUID(),proposalId:proposal.event.id,baseId:goals.current.publication.id,agreementId:null,agreementReference:"Synthetic prior agreed reference"};
 slot=vacant(["abdf-goals-v1","abdf-exchange-v1","abdf-history-feedback-v1"]);inserted=undefined;
 mock.controls.afterMissingMeta=async id=>{if(id!==slot)return;mock.controls.afterMissingMeta=null;inserted=await worker.appendGoal(studentId,"owner",pub);};
 try{recovered=await listD02(studentId);}finally{mock.controls.afterMissingMeta=null;}
 assert.ok(inserted);assert.equal(recovered.goal.id,inserted.event.id);assert.equal(recovered.rubric,null);assert.deepEqual(recovered.observations,[]);
 assert.ok(!("nextSlot" in recovered)&&!("legacyDigest" in recovered));
 assert.ok(recovered.runs.length>0,"prior immutable runs retained");
 assert.equal((await appendD02(studentId,request)).event.id,await (async()=>{const r=await worker.appendD02(studentId,request);return r.event.id;})());
});
