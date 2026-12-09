// Only loaded explicitly by the isolated HTTP test runner.
import {createMockDrive,rootId,studentId,sha,wav,fixturePedagogyAnchors} from "./mock-drive.mjs";
import {scryptSync} from "node:crypto";
import {appendFileSync} from "node:fs";
import {runtimeFixtureEnv} from "./auth-db-fixture.mjs";
const realFetch=globalThis.fetch;
const mock=createMockDrive();

 // Explicit synthetic B history for parity checks; no production credentials or learner data.
 const fixtureB="be03f73d-c52e-44b9-a42e-d49e247e3d81";
 const seed=(id,mimeType,bytes,props,createdTime)=>{
  const b=Buffer.from(bytes),hash=sha(b);
  mock.objects.set(id,{bytes:b,meta:{id,name:id,mimeType,size:String(b.length),parents:[rootId],shared:false,trashed:false,appProperties:{...props,studentId:fixtureB,sha256:hash},createdTime,sha256Checksum:hash,permissions:[{type:"user",role:"owner"}]}});
 };
 const seedGoal={targetLanguage:"Spanish",supportLanguage:"English",objectives:[{original:"Fixture B published narrative goal",task:"Tell a different story",behavior:"Listener recovers a relation",context:"Synthetic second assignment",evidence:"Synthetic audio",comparison:"Comparable oral tasks",criterion:"Identify a cause"}]};
 const propB={kind:"proposal",requestId:"cae0b4d5-b249-4d85-8f15-3bb884531001",baseId:null,derivedFrom:null,content:seedGoal,actor:"owner"};
 const pubB={kind:"publication",requestId:"cae0b4d5-b249-4d85-8f15-3bb884531002",proposalId:"fixture_seed_goal_b_proposal",baseId:null,agreementId:null,agreementReference:"Synthetic preloaded prior agreement for B only",actor:"owner"};
 for(const [id,event,at] of [["fixture_seed_goal_b_proposal",propB,"2026-11-20T10:00:00.000Z"],["fixture_seed_goal_b_publication",pubB,"2026-11-20T10:01:00.000Z"]])seed(id,"application/json",JSON.stringify(event),{abdfKind:"abdf-goals-v1",requestId:event.requestId,actor:event.actor,goalKind:event.kind},at);
 const seedAudio=wav(1400);
 seed("fixture_seed_practice_b","audio/wav",seedAudio,{abdfKind:"abdf-practice-v1",draftId:"cae0b4d5-b249-4d85-8f15-3bb884531003",committed:"1",task:"john4-well-v1",notice:"abdf-pilot-audio-v1"},"2026-11-20T10:02:00.000Z");
 const feedB={kind:"feedback",requestId:"cae0b4d5-b249-4d85-8f15-3bb884531004",sampleId:"fixture_seed_practice_b",observation:"Fixture B published teacher feedback",nextStep:"Try a distinct synthetic task",action:"continue"};
 seed("fixture_seed_feedback_b","application/json",JSON.stringify(feedB),{abdfKind:"abdf-exchange-v1",requestId:feedB.requestId,exchangeKind:feedB.kind},"2026-11-20T10:03:00.000Z");

const hash=(password,salt)=>"scrypt$"+salt+"$"+scryptSync(password,salt,64).toString("hex");
Object.assign(process.env,{
 VERCEL:"1",GOOGLE_DRIVE_CLIENT_ID:"fixture-client",GOOGLE_DRIVE_CLIENT_SECRET:"fixture-secret",GOOGLE_DRIVE_REFRESH_TOKEN:"fixture-refresh",GOOGLE_DRIVE_FOLDER_ID:rootId,
 APP_SESSION_SECRET:"fixture-only-not-a-real-secret-01234567890123456789",
 ABDF_PEDAGOGY_ATOMIC_ANCHORS_JSON:JSON.stringify(fixturePedagogyAnchors(mock,[studentId,fixtureB,"af20564a-36eb-45c5-97a1-c46d62f9c120"])),
 ABDF_D02_ATOMIC_ANCHOR_JSON:JSON.stringify({version:2,scopeSha256:sha(Buffer.from(JSON.stringify(["abdf-d02-atomic-v2",rootId,studentId]))),legacyHead:sha(Buffer.from("[]")),legacyDigest:sha(Buffer.from("[]")),firstSlot:"fixture_d02_atomic_first_0001"}),
 AUTH_USERNAME:"fixture-owner",AUTH_PASSWORD_HASH:hash("synthetic-owner-initial-42","1".repeat(32)),AUTH_FORCE_PASSWORD_CHANGE:"1",
 ABDF_ADDITIONAL_STUDENTS_JSON:JSON.stringify([{id:"be03f73d-c52e-44b9-a42e-d49e247e3d81",username:"fixture-student-b",name:"Fixture Student B",teacherAssigned:true,passwordHash:hash("synthetic-student-b-42","3".repeat(32))},{id:"af20564a-36eb-45c5-97a1-c46d62f9c120",username:"fixture-student-c",name:"Fixture Unassigned C",teacherAssigned:false,passwordHash:hash("synthetic-student-c-42","4".repeat(32))}]),
 ABDF_STUDENT_ID:studentId,ABDF_STUDENT_USERNAME:"fixture-student",ABDF_STUDENT_PASSWORD_HASH:hash("synthetic-student-initial-42","2".repeat(32)),ABDF_STUDENT_FORCE_PASSWORD_CHANGE:"1",
});
if(process.env.ABDF_TEST_NETLIFY==="1")Object.assign(process.env,{VERCEL:"0",SITE_ID:"674eb367-4c53-4e49-8c39-9db206a8e775",ABDF_NETLIFY_SITE_ID:"674eb367-4c53-4e49-8c39-9db206a8e775",ABDF_NETLIFY_INGRESS_VERIFIED:"1"});
// Isolated negative readiness fixture only; never used by production code.
if(process.env.ABDF_TEST_PEDAGOGY_PAUSED==="1")delete process.env.ABDF_PEDAGOGY_ATOMIC_ANCHORS_JSON;
Object.assign(process.env,{ABDF_PILOT_LANGUAGE_ENABLED:"1",GROQ_API_KEY:"synthetic-groq-only"});
const speechCalls=new Set(),blockCalls=new Map();
const recoveryMailbox=process.env.ABDF_RECOVERY_TEST_MAILBOX;
if(recoveryMailbox){
 Object.assign(process.env,{
  AUTH_EMAIL:"owner@example.test",
  ...runtimeFixtureEnv(),
  ABDF_RECOVERY_MAIL_ENABLED:"1",ABDF_CONTACT_CHANGE_ENABLED:"1",ABDF_RECOVERY_MAIL_CLIENT_ID:"fixture-recovery-mail",ABDF_RECOVERY_MAIL_CLIENT_SECRET:"fixture-mail-only",ABDF_RECOVERY_MAIL_REFRESH_TOKEN:"fixture-mail-only",ABDF_RECOVERY_MAIL_FROM:"sender@example.test"
 });
}
globalThis.fetch=(input,init)=>{
 const url=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url);
 if(recoveryMailbox&&url.hostname==="oauth2.googleapis.com"&&String(init?.body).includes("client_id=fixture-recovery-mail"))return Promise.resolve(Response.json({access_token:"fixture-recovery-mail-access",scope:"https://www.googleapis.com/auth/gmail.send"}));
 if(recoveryMailbox&&url.hostname==="gmail.googleapis.com"){
  if(url.pathname!=="/gmail/v1/users/me/messages/send"||new Headers(init?.headers).get("Authorization")!=="Bearer fixture-recovery-mail-access")throw Error("Unexpected synthetic mail destination");
  const mime=Buffer.from(JSON.parse(init.body).raw,"base64url").toString("utf8");
  appendFileSync(recoveryMailbox,JSON.stringify({mime})+"\n",{mode:0o600});
  return Promise.resolve(Response.json({id:"fixture-synthetic-mail"}));
 }
 if(url.hostname==="api.groq.com"){
  if(new Headers(init?.headers).get("Authorization")!=="Bearer synthetic-groq-only")throw Error("Nonfixture Groq authorization");
  if(url.pathname==="/openai/v1/audio/transcriptions"){
   return (async()=>{const file=init.body.get("file"),bytes=Buffer.from(await file.arrayBuffer()),hash=sha(bytes);
    if(init.body.get("model")!=="whisper-large-v3"||!Array.from(mock.objects.values()).some(x=>x.meta.appProperties?.sha256===hash&&x.meta.appProperties?.studentId===studentId)||speechCalls.has(hash))throw Error("Unverified or repeated synthetic audio send");
    speechCalls.add(hash);
    if(bytes.length===44+650000*2){const segments=Array.from({length:205},(_,i)=>({start:i*.15,end:i*.15+.12,text:"Synthetic block evidence "+(i+1)}));return Response.json({text:segments.map(s=>s.text).join(" "),language:"es",segments});}
    if(process.env.ABDF_TEST_TRANSCRIPT_REVIEW==="1"){const segments=Array.from({length:65},(_,i)=>({start:i*.03,end:i*.03+.025,text:"Synthetic segment "+(i+1)}));return Response.json({text:segments.map(s=>s.text).join(" "),language:"es",segments});}
    if(process.env.ABDF_TEST_TRANSCRIPT_SYNC==="1")return Response.json({text:"Synthetic first. Synthetic second. Synthetic overlap. Synthetic last.",language:"es",segments:[{start:.1,end:.6,text:"Synthetic first."},{start:.6,end:1.1,text:"Synthetic second."},{start:.9,end:1.3,text:"Synthetic overlap."},{start:1.5,end:1.8,text:"Synthetic last."}]});
    return Response.json({text:"Synthetic learner phrase. Synthetic teacher phrase.",language:"es",segments:[{start:0,end:.005,text:"Synthetic learner phrase."},{start:.005,end:.01,text:"Synthetic teacher phrase."}]});
   })();
  }
  if(url.pathname==="/openai/v1/chat/completions"){
   const body=JSON.parse(init.body),p=JSON.parse(body.messages[1].content);
   if(p.utterances[0]?.text?.startsWith("Synthetic block evidence ")){
    const ids=Array.from({length:205},(_,i)=>i).filter(i=>i!==2&&i!==201).map(i=>"segment-"+(i+1)),start=ids.indexOf(p.utterances[0].segment_id),block=Math.floor(start/100);
    const expected=ids.slice(block*100,(block+1)*100),context=block?ids.slice(block*100-2,block*100):[];
    if(body.model!=="openai/gpt-oss-120b"||start!==block*100||!expected.length||JSON.stringify(p.utterances.map(s=>s.segment_id))!==JSON.stringify(expected)||JSON.stringify((p.context_only??[]).map(s=>s.segment_id))!==JSON.stringify(context)||!p.criteria.some(c=>c.id==="related-narrative"))throw Error("Unexpected long block projection");
    const count=(blockCalls.get(block)??0)+1;blockCalls.set(block,count);if(count>(block===1?2:1))throw Error("Unexpected repeated synthetic block call");
    const target=block===1&&count===1?p.context_only[0]:p.utterances[0];
    return Promise.resolve(Response.json({choices:[{message:{content:JSON.stringify({summary:"Synthetic block review",findings:[{criterion_id:"related-narrative",segment_id:target.segment_id,observed:target.text,suggested:"Synthetic suggestion",explanation:"Synthetic exact evidence only",timestamp:target.start}],lesson_recommendations:[]})}}]}));
   }
   if(process.env.ABDF_TEST_TRANSCRIPT_REVIEW==="1"){
    const target=p.utterances[0];
    if(body.model!=="openai/gpt-oss-120b"||p.utterances.length!==1||target.text!=="Synthetic corrected first"||!p.criteria.some(c=>c.id==="narrative-browser"))throw Error("Unexpected browser linguistic projection");
    return Promise.resolve(Response.json({choices:[{message:{content:JSON.stringify({summary:"Synthetic browser interpretation",findings:[{criterion_id:"narrative-browser",segment_id:target.segment_id,observed:target.text,suggested:"Synthetic suggestion",explanation:"Synthetic exact evidence only",timestamp:target.start}],lesson_recommendations:[]})}}]}));
   }
   if(body.model!=="openai/gpt-oss-120b"||p.utterances.length!==1||p.utterances[0].text!=="Synthetic learner phrase."||p.criteria[0].id!=="narrative-area")throw Error("Unexpected synthetic linguistic projection");
   return Promise.resolve(Response.json({choices:[{message:{content:JSON.stringify({summary:"Synthetic private interpretation",findings:[{criterion_id:p.criteria[0].id,segment_id:p.utterances[0].segment_id,observed:"learner phrase",suggested:"Synthetic suggestion",explanation:"Synthetic literal explanation",timestamp:0}],lesson_recommendations:[]})}}]}));
  }
  throw Error("Unapproved Groq path in isolated test");
 }
 if(["oauth2.googleapis.com","www.googleapis.com"].includes(url.hostname))return mock.fetch(input instanceof URL?input.href:input,init);
 if(["127.0.0.1","localhost"].includes(url.hostname))return realFetch(input,init);
 throw new Error("Isolated test blocked external destination.");
};
