import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createServer} from "node:net";
import {fileURLToPath} from "node:url";
import {randomUUID} from "node:crypto";
import {wav,sha} from "./fixtures/mock-drive.mjs";
const port=await new Promise((resolve,reject)=>{const s=createServer();s.once("error",reject);s.listen(0,"127.0.0.1",()=>{const p=s.address().port;s.close(()=>resolve(p));});});
const base="http://127.0.0.1:"+port;
const preload=new URL("./fixtures/http-mock-drive.mjs",import.meta.url).href;
const next=fileURLToPath(new URL("../node_modules/next/dist/bin/next",import.meta.url));
const server=spawn(process.execPath,["--import",preload,next,"start","--hostname","127.0.0.1","--port",String(port)],{stdio:["ignore","pipe","pipe"],env:{...process.env,NEXT_TELEMETRY_DISABLED:"1"},windowsHide:true});
let logs="",checks=0;
server.stdout.on("data",b=>logs+=b.toString());server.stderr.on("data",b=>logs+=b.toString());
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function check(label){checks++;console.log("PASS "+label);}
const jar=()=>new Map();
async function req(path,{cookies=jar(),method="GET",body,headers={}}={}){
 const h=new Headers(headers);if(cookies.size)h.set("Cookie",[...cookies].map(([k,v])=>k+"="+v).join("; "));
 if(body!==undefined&&!(body instanceof Uint8Array)){h.set("Content-Type","application/json");body=JSON.stringify(body);}
 const r=await fetch(base+path,{method,body,headers:h,redirect:"manual"});
 for(const sc of r.headers.getSetCookie()){const part=sc.split(";")[0],pos=part.indexOf("=");if(pos>0){const k=part.slice(0,pos),v=part.slice(pos+1);if(v)cookies.set(k,v);else cookies.delete(k);}}
 return r;
}
async function expectJSON(path,options,status=200){const r=await req(path,options);assert.equal(r.status,status,path+" response "+r.status);return r.json();}
try{
 let ready=false;
 for(let i=0;i<100;i++){if(server.exitCode!==null)throw new Error("Server exited");try{const r=await fetch(base);if(r.ok){ready=true;break;}}catch{}await wait(250);}
 assert.ok(ready,"Server started");
 for(const path of ["/","/practica","/expediente","/manifest.webmanifest"]){assert.equal((await req(path)).status,200);}
 check("compiled entry, practice, teacher and manifest routes");
 const h=await expectJSON("/api/setup/status",{});assert.equal(h.authConfigured,true);assert.equal(h.studentAuthConfigured,true);assert.equal(h.driveConfigured,true);check("runtime setup status on synthetic configuration");
 assert.equal((await req("/api/practice/samples")).status,401);check("anonymous evidence denied");
 const student=jar(),owner=jar();
 await expectJSON("/api/practice/auth",{cookies:student,method:"POST",body:{username:"fixture-student",password:"synthetic-student-initial-42"}});
 const bootstrap=await expectJSON("/api/practice/auth",{cookies:student});assert.equal(bootstrap.role,"student");assert.equal(bootstrap.forcePasswordChange,true);
 assert.equal((await req("/api/practice/samples",{cookies:student})).status,401);
 assert.equal((await req("/api/students",{cookies:student})).status,401);
 const oldStudent=new Map(student);
 await expectJSON("/api/practice/auth/change",{cookies:student,method:"POST",body:{newPassword:"synthetic-student-rotated-42"}});
 assert.equal((await req("/api/practice/auth",{cookies:oldStudent})).status,401);
 assert.equal((await expectJSON("/api/practice/auth",{cookies:student})).forcePasswordChange,false);
 check("student bootstrap, persistent rotation, stale session denial and teacher API denial");
 assert.equal((await expectJSON("/api/practice/samples",{cookies:student})).samples.length,0);check("empty real fixture list without fictitious samples");
 const b=wav(650000),digest=sha(b),draftId=randomUUID(),init={draftId,mimeType:"audio/wav",sizeBytes:b.length,sha256:digest,noticeVersion:"abdf-pilot-audio-v1",recording:true,storage:true};
 assert.equal((await req("/api/practice/samples",{cookies:student,method:"POST",body:{...init,storage:false}})).status,503);
 const start=await expectJSON("/api/practice/samples",{cookies:student,method:"POST",body:init});assert.equal(start.done,false);
 const part=await expectJSON("/api/practice/upload",{cookies:student,method:"POST",headers:{"x-abdf-upload":start.token,"x-abdf-offset":"0","Content-Type":"application/octet-stream"},body:b.subarray(0,1048576)});assert.equal(part.nextOffset,1048576);
 assert.equal((await expectJSON("/api/practice/samples",{cookies:student})).samples.length,0);
 const resume=await expectJSON("/api/practice/upload",{cookies:student,method:"POST",headers:{"x-abdf-upload":start.token,"x-abdf-status":"1"}});assert.equal(resume.nextOffset,1048576);
 const done=await expectJSON("/api/practice/upload",{cookies:student,method:"POST",headers:{"x-abdf-upload":start.token,"x-abdf-offset":"1048576","Content-Type":"application/octet-stream"},body:b.subarray(1048576)});assert.equal(done.done,true);assert.equal(done.sample.sha256,digest);
 const repeat=await expectJSON("/api/practice/samples",{cookies:student,method:"POST",body:init});assert.equal(repeat.sample.id,done.sample.id);
 check("two-chunk upload, interruption/resume, receipt and replay deduplication");
 const newStudent=jar();await expectJSON("/api/practice/auth",{cookies:newStudent,method:"POST",body:{username:"fixture-student",password:"synthetic-student-rotated-42"}});
 const list=(await expectJSON("/api/practice/samples",{cookies:newStudent})).samples;assert.equal(list.length,1);assert.equal(list[0].sha256,digest);
 const audioPath="/api/practice/audio/"+done.sample.id;
 const read=await req(audioPath,{cookies:newStudent});assert.equal(read.status,200);assert.equal(sha(Buffer.from(await read.arrayBuffer())),digest);
 const range=await req(audioPath,{cookies:newStudent,headers:{Range:"bytes=0-43"}});assert.equal(range.status,206);assert.deepEqual(Buffer.from(await range.arrayBuffer()),b.subarray(0,44));
 assert.equal((await req(audioPath)).status,401);check("new student session recovers byte-identical audio; range and anonymous denial");
 await expectJSON("/api/auth/login",{cookies:owner,method:"POST",body:{username:"fixture-owner",password:"synthetic-owner-initial-42"}});
 assert.equal((await expectJSON("/api/auth/me",{cookies:owner})).forcePasswordChange,true);
 assert.equal((await req("/api/practice/samples",{cookies:owner})).status,401);
 const oldOwner=new Map(owner);
 await expectJSON("/api/auth/change-password",{cookies:owner,method:"POST",body:{newPassword:"synthetic-owner-rotated-42"}});
 assert.equal((await req("/api/auth/me",{cookies:oldOwner})).status,401);
 assert.equal((await expectJSON("/api/auth/me",{cookies:owner})).role,"owner");
 const got=await expectJSON("/api/practice/samples",{cookies:owner});assert.equal(got.role,"owner");assert.equal(got.samples.length,1);assert.equal(got.samples[0].id,done.sample.id);
 const teacherAudio=await req(audioPath,{cookies:owner});assert.equal(teacherAudio.status,200);assert.equal(sha(Buffer.from(await teacherAudio.arrayBuffer())),digest);
 assert.equal((await req("/api/practice/upload",{cookies:owner,method:"POST",headers:{"x-abdf-upload":start.token,"x-abdf-status":"1"}})).status,401);
 check("teacher rotation, assigned expediente and byte-identical playback, no student write with teacher cookie");

 const exchange="/api/practice/exchange";
 assert.equal((await req(exchange)).status,401);
 assert.deepEqual((await expectJSON(exchange,{cookies:newStudent})).items,[]);
 const word={kind:"word",requestId:randomUUID(),sampleId:done.sample.id,word:"well",context:"the place",share:true};
 assert.equal((await req(exchange,{cookies:newStudent,method:"POST",body:{...word,share:false}})).status,400);
 assert.equal((await req(exchange,{cookies:owner,method:"POST",body:word})).status,403);
 const w=await expectJSON(exchange,{cookies:newStudent,method:"POST",body:word});
 assert.equal(w.item.word,"well");assert.equal((await expectJSON(exchange,{cookies:newStudent,method:"POST",body:word})).item.id,w.item.id);
 assert.equal((await req(exchange,{cookies:newStudent,method:"POST",body:{...word,word:"water"}})).status,409);
 const feedback={kind:"feedback",requestId:randomUUID(),sampleId:done.sample.id,observation:"Evidence reviewed.",nextStep:"Try pozo.",action:"continue",share:true};
 assert.equal((await req(exchange,{cookies:newStudent,method:"POST",body:feedback})).status,403);
 assert.equal((await req(exchange,{cookies:owner,method:"POST",body:{...feedback,sampleId:"unknown_sample_123"}})).status,400);
 const f=await expectJSON(exchange,{cookies:owner,method:"POST",body:feedback});
 const fromStudent=await expectJSON(exchange,{cookies:newStudent});assert.equal(fromStudent.items.length,2);assert.ok(fromStudent.items.some(x=>x.id===f.item.id&&x.nextStep==="Try pozo."));
 assert.equal((await expectJSON(exchange,{cookies:owner})).items.length,2);
 check("student vocabulary and explicit teacher feedback persist, with sample authorization, consent, replay and role checks");

 const history="/api/history";
 assert.equal((await req(history)).status,401);
 assert.equal((await req(history+"/assets",{cookies:newStudent,method:"POST",body:{}})).status,401);
 assert.deepEqual((await expectJSON(history,{cookies:owner})).sessions,[]);
 const {formalM4a,formalPart1,formalPart2,formalCombined}=await import("./fixtures/history-media.mjs");
 const permission="Synthetic recorded permission";
 const put=async(seq,slot,bytes,mime)=>{
  const body={sequence:seq,slot,draftId:randomUUID(),mimeType:mime,sizeBytes:bytes.length,sha256:sha(bytes),authorizationReference:permission,recording:true,storage:true};
  const s=await expectJSON(history+"/assets",{cookies:owner,method:"POST",body});
  assert.equal(s.done,false);
  assert.equal((await req(history+"/upload",{cookies:newStudent,method:"POST",headers:{"x-abdf-upload":s.token,"x-abdf-status":"1"}})).status,401);
  assert.equal((await req("/api/practice/upload",{cookies:newStudent,method:"POST",headers:{"x-abdf-upload":s.token,"x-abdf-status":"1"}})).status,503);
  const done=await expectJSON(history+"/upload",{cookies:owner,method:"POST",headers:{"x-abdf-upload":s.token,"x-abdf-offset":"0"},body:bytes});
  assert.equal(done.done,true);assert.equal(done.asset.sha256,body.sha256);
  assert.equal((await req(history+"/audio/"+done.asset.id,{cookies:newStudent})).status,404);
  return {...done.asset,name:slot+(mime==="audio/mp4"?".m4a":".mp3")};
 };
 const first=await put(1,"original-1",formalM4a(),"audio/mp4");
 const commit={sequence:1,title:"Synthetic formal session one",recordedAt:null,authorizationReference:permission,recording:true,storage:true,assets:[first]};
 assert.equal((await req(history,{cookies:newStudent,method:"POST",body:commit})).status,401);
 assert.equal((await req(history,{cookies:owner,method:"POST",body:{...commit,storage:false}})).status,400);
 const one=await expectJSON(history,{cookies:owner,method:"POST",body:commit});
 assert.equal((await expectJSON(history,{cookies:owner,method:"POST",body:commit})).session.id,one.session.id);
 assert.equal((await req(history,{cookies:owner,method:"POST",body:{...commit,title:"Changed"}})).status,409);
 const parts=[];for(const [slot,b] of [["original-1",formalPart1()],["original-2",formalPart2()],["playback",formalCombined()]])parts.push(await put(2,slot,b,"audio/mpeg"));
 const two=await expectJSON(history,{cookies:owner,method:"POST",body:{...commit,sequence:2,title:"Synthetic formal session two",assets:parts}});
 assert.equal(two.session.proof.method,"exact-coded-mp3-frames");
 const hl=await expectJSON(history,{cookies:newStudent});assert.equal(hl.sessions.length,2);assert.equal(hl.sessions[0].authorizationReference,undefined);
 const audio=await req(history+"/audio/"+parts[2].id,{cookies:newStudent});assert.equal(audio.status,200);assert.equal(sha(Buffer.from(await audio.arrayBuffer())),parts[2].sha256);
 const hr=await req(history+"/audio/"+parts[2].id,{cookies:owner,headers:{Range:"bytes=0-31"}});assert.equal(hr.status,206);
 assert.equal((await req(history+"/audio/"+parts[2].id)).status,401);
 assert.equal((await req("/api/practice/audio/"+parts[2].id,{cookies:newStudent})).status,404);
 assert.equal((await expectJSON("/api/practice/samples",{cookies:newStudent})).samples.length,1);
 check("historical owner-only import, consent, two original sessions, exact combined proof, assigned playback and independent practice");

 const original=parts[0],historicalNote={kind:"history-feedback",requestId:randomUUID(),sampleId:original.id,history:{sessionId:two.session.id,sequence:2,sha256:original.sha256,startMs:0,endMs:Math.min(100,original.durationMs),speaker:"student",attribution:"teacher-listened"},reviewed:true,observation:"Synthetic original reviewed.",nextStep:"Retell a new example.",action:"continue",share:true};
 assert.equal((await req(exchange,{cookies:newStudent,method:"POST",body:historicalNote})).status,403);
 assert.equal((await req(exchange,{cookies:owner,method:"POST",body:{...historicalNote,share:false}})).status,400);
 assert.equal((await req(exchange,{cookies:owner,method:"POST",body:{...historicalNote,reviewed:false}})).status,400);
 assert.equal((await req(exchange,{cookies:owner,method:"POST",body:{...historicalNote,sampleId:parts[2].id,history:{...historicalNote.history,sha256:parts[2].sha256}}})).status,400);
 assert.equal((await req(exchange,{cookies:owner,method:"POST",body:{...historicalNote,history:{...historicalNote.history,endMs:original.durationMs+1}}})).status,400);
 assert.equal((await req(exchange,{cookies:owner,method:"POST",body:{...historicalNote,history:{...historicalNote.history,speaker:"unknown",attribution:"unresolved"}}})).status,400);
 const historicalSaved=await expectJSON(exchange,{cookies:owner,method:"POST",body:historicalNote});
 assert.deepEqual(historicalSaved.item.history,historicalNote.history);
 assert.equal((await expectJSON(exchange,{cookies:owner,method:"POST",body:historicalNote})).item.id,historicalSaved.item.id);
 assert.equal((await req(exchange,{cookies:owner,method:"POST",body:{...historicalNote,nextStep:"Different"}})).status,409);
 const sharedHistory=(await expectJSON(exchange,{cookies:newStudent})).items;
 assert.equal(sharedHistory.length,3);assert.ok(sharedHistory.some(x=>x.id===historicalSaved.item.id&&x.kind==="history-feedback"));
 check("teacher-reviewed historical feedback: original hash, bounded interval, speaker, consent, role, immutable replay and student recovery");

 const goals="/api/goals";
 assert.equal((await req(goals)).status,401);
 const g0=await expectJSON(goals,{cookies:newStudent});assert.equal(g0.state.current,null);
 const goalContent={targetLanguage:"Spanish",supportLanguage:"English",objectives:[{original:"Synthetic goal",task:"Tell a new story",behavior:"Listener identifies participants",context:"Independent speech",evidence:"Reviewed original audio",comparison:"Comparable task and help",criterion:"Identify who asked for what"}]};
 const gProposal={kind:"proposal",requestId:randomUUID(),baseId:null,derivedFrom:null,content:goalContent,confirm:true};
 assert.equal((await req(goals,{cookies:owner,method:"POST",body:{...gProposal,confirm:false}})).status,400);
 const gp=await expectJSON(goals,{cookies:owner,method:"POST",body:gProposal});assert.equal(gp.state.current,null);
 const gAgreement={kind:"agreement",requestId:randomUUID(),proposalId:gp.event.id,confirm:true};
 assert.equal((await req(goals,{cookies:owner,method:"POST",body:gAgreement})).status,403);
 const ga=await expectJSON(goals,{cookies:newStudent,method:"POST",body:gAgreement});assert.equal(ga.state.current,null);
 const gPublish={kind:"publication",requestId:randomUUID(),proposalId:gp.event.id,baseId:null,agreementId:ga.event.id,agreementReference:"",confirm:true};
 assert.equal((await req(goals,{cookies:newStudent,method:"POST",body:gPublish})).status,403);
 assert.equal((await req(goals,{cookies:owner,method:"POST",body:{...gPublish,agreementId:null}})).status,400);
 const gv=await expectJSON(goals,{cookies:owner,method:"POST",body:gPublish});assert.equal(gv.state.current.version,1);
 assert.equal((await expectJSON(goals,{cookies:owner,method:"POST",body:gPublish})).event.id,gv.event.id);
 assert.equal((await req(goals,{cookies:owner,method:"POST",body:{...gProposal,requestId:randomUUID()}})).status,409);
 const gp2=await expectJSON(goals,{cookies:newStudent,method:"POST",body:{...gProposal,requestId:randomUUID(),baseId:gv.event.id,content:{...goalContent,objectives:[{...goalContent.objectives[0],original:"Suggest a different goal"}]}}});
 assert.equal(gp2.state.current.version,1);assert.equal(gp2.event.actor,"student");
 assert.deepEqual((await expectJSON(goals,{cookies:newStudent})).state.current.proposal.content,goalContent);
 check("goal proposal, explicit student agreement, teacher-only publication, immutable version, stale rejection, student suggestion");

 const d02="/api/d02";
 assert.equal((await req(d02)).status,401);
 assert.equal((await req(d02,{cookies:newStudent})).status,403);
 let ds=(await expectJSON(d02,{cookies:owner})).state;
 assert.equal(ds.goal.id,gv.event.id);assert.equal(ds.rubric,null);assert.equal(ds.sources.length,3);
 const dReq=(kind,extra={})=>({kind,requestId:randomUUID(),expectedHead:ds.head,goalId:ds.goal.id,confirm:true,...extra});
 const rubricReq=dReq("rubric",{baseId:null,areas:[{id:"narrative-area",goalIndex:0,criterion:"Synthetic observable criterion",exercise:"Synthetic original practice",relevance:2,practiceUtility:1}]});
 assert.equal((await req(d02,{cookies:newStudent,method:"POST",body:rubricReq})).status,403);
 const dr=await expectJSON(d02,{cookies:owner,method:"POST",body:rubricReq});ds=dr.state;
 const ob=dReq("observation",{rubricId:dr.event.id,logicalId:randomUUID(),baseId:null,sourceId:original.id,areaId:"narrative-area",productionId:"fixture-performance-1",order:1,startMs:0,endMs:Math.min(100,original.durationMs),taskClass:"narrative",context:"comparable synthetic narration",modality:"oral",comparisonKey:"narrative-1",language:"Spanish",help:"none",speaker:"student",attribution:"teacher-reviewed",quality:"adequate",coverage:"complete",opportunity:"eligible",outcome:"difficulty",independent:true,impact:2,reason:"Synthetic observation, not real pedagogy",listened:true});
 assert.equal((await req(d02,{cookies:owner,method:"POST",body:{...ob,sourceId:parts[2].id}})).status,400);
 assert.equal((await req(d02,{cookies:owner,method:"POST",body:{...ob,attribution:"unresolved"}})).status,400);
 const dv=await expectJSON(d02,{cookies:owner,method:"POST",body:ob});ds=dv.state;
 assert.equal(dv.event.payload.sourceSha256,original.sha256);
 const rr=dReq("run",{rubricId:dr.event.id});
 const result=await expectJSON(d02,{cookies:owner,method:"POST",body:rr});ds=result.state;
 assert.equal(result.event.payload.result.measurements[0].denominator,1);assert.equal(result.event.payload.result.measurements[0].difficultyRate,1);
 assert.equal((await expectJSON(d02,{cookies:owner,method:"POST",body:rr})).event.id,result.event.id);
 assert.equal((await expectJSON(d02,{cookies:owner})).state.runs[0].payload.resultSha256,result.event.payload.resultSha256);
 assert.equal((await req(d02,{cookies:newStudent})).status,403);
 check("D02 private reviewed rubric, original-bound observation, reproducible run, idempotency and student denial");

 const draftReq=dReq("rubric-draft",{baseId:dr.event.id,areas:rubricReq.areas});
 assert.equal((await req(d02,{cookies:newStudent,method:"POST",body:draftReq})).status,403);
 const draft=await expectJSON(d02,{cookies:owner,method:"POST",body:draftReq});ds=draft.state;
 assert.equal(draft.event.payload.status,"draft-not-approved");assert.equal(ds.rubric.id,dr.event.id);assert.equal(ds.drafts[0].id,draft.event.id);
 const practice=dReq("practice-source",{sampleId:done.sample.id,recordedDate:"2026-12-03",sessionReason:"Synthetic date confirmed",reviewedSession:true,durationMs:86400000,sha256:"0".repeat(64)});
 assert.equal((await req(d02,{cookies:newStudent,method:"POST",body:practice})).status,403);
 const pv=await expectJSON(d02,{cookies:owner,method:"POST",body:practice});ds=pv.state;
 assert.equal(pv.event.payload.sha256,digest);assert.ok(pv.event.payload.durationMs>0&&pv.event.payload.durationMs<86400000);
 assert.ok(ds.sources.some(x=>x.id===done.sample.id&&x.kind==="practice-original"));
 const ob2=dReq("observation",{...ob,requestId:randomUUID(),expectedHead:ds.head,logicalId:randomUUID(),productionId:"fixture-performance-2",order:2,startMs:ob.endMs,endMs:Math.min(original.durationMs,ob.endMs+20)});
 const second=await expectJSON(d02,{cookies:owner,method:"POST",body:ob2});ds=second.state;
 const rr2=await expectJSON(d02,{cookies:owner,method:"POST",body:dReq("run",{rubricId:dr.event.id})});ds=rr2.state;
 const cohort=rr2.event.payload.result.candidates.find(c=>c.state==="corroborated").cohort;
 const intervention=dReq("intervention",{rubricId:dr.event.id,runId:rr2.event.id,cohort,order:3,performedDate:"2026-12-02",strategy:"Synthetic strategy",exercise:"Synthetic practice",newTask:"Synthetic comparable task",effort:"Synthetic observed effort",performed:true});
 assert.equal((await req(d02,{cookies:newStudent,method:"POST",body:intervention})).status,403);
 assert.equal((await req(d02,{cookies:owner,method:"POST",body:{...intervention,performed:false}})).status,400);
 const iv=await expectJSON(d02,{cookies:owner,method:"POST",body:intervention});ds=iv.state;
 const transfer=(n,patch={})=>dReq("observation",{...ob,requestId:randomUUID(),expectedHead:ds.head,logicalId:randomUUID(),sourceId:done.sample.id,productionId:"new-performance-"+n,order:3+n,startMs:(n-1)*30,endMs:(n-1)*30+20,phase:"new",interventionId:iv.event.id,outcome:"success",...patch});
 assert.equal((await req(d02,{cookies:owner,method:"POST",body:transfer(1,{sourceId:original.id})})).status,400);
 for(const n of [1,2]){const v=await expectJSON(d02,{cookies:owner,method:"POST",body:transfer(n)});ds=v.state;}
 const tr=await expectJSON(d02,{cookies:owner,method:"POST",body:dReq("run",{rubricId:dr.event.id})});ds=tr.state;
 assert.equal(tr.event.payload.result.candidates.find(c=>c.cohort===cohort).state,"provisional-resolution");
 const fresh=(await expectJSON(d02,{cookies:owner})).state;assert.equal(fresh.interventions[0].id,iv.event.id);assert.equal(fresh.runs.at(-1).payload.resultSha256,tr.event.payload.resultSha256);assert.equal(fresh.rubric.id,dr.event.id);
 check("D02 draft not active, server-proven practice duration, role-safe intervention and two independent transfer observations");


 await expectJSON("/api/practice/auth",{cookies:newStudent,method:"DELETE"});assert.equal((await req(audioPath,{cookies:newStudent})).status,401);
 await expectJSON("/api/auth/logout",{cookies:owner,method:"POST"});assert.equal((await req(audioPath,{cookies:owner})).status,401);check("both logouts revoke client access");
 console.log(JSON.stringify({status:"PASS_HTTP_SYNTHETIC",checks,scope:"actual compiled Next routes and synthetic Drive only; no real provider/device/production certification"}));
}catch(e){console.error(String(e));console.error(logs.slice(-4000));process.exitCode=1;}
finally{server.kill();await Promise.race([new Promise(r=>server.once("exit",r)),wait(2000)]);}
