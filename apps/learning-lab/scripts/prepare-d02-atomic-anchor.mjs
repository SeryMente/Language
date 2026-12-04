// Explicit cloud-only infrastructure preflight; never imported by application routes.
// Uses existing runtime credentials inside Vercel; emits derived anchor only, no
// secret values, usernames, student ID, root ID, corpus or pedagogical writes.
// Do not promote a deployment built with reserve mode. No default build hook.
import {createHash,randomUUID} from "node:crypto";
import {privateRoot,listD02,reserveD02Anchor} from "../src/lib/pilot-drive.ts";
const mode=process.argv[2],allowed=new Set(["reserve","verify"]);
const report={mode,scope:process.env.ABDF_D02_BOOTSTRAP_FIXTURE==="1"?"synthetic-fixture":"authorized-cloud-runtime",status:"PENDING",realLearnerWrites:false,credentialsExposed:false};
const API="https://www.googleapis.com/drive/v3",UPLOAD="https://www.googleapis.com/upload/drive/v3";
const need=k=>{const v=process.env[k];if(typeof v!=="string"||v.length<1||/^(\*+|hidden)$/i.test(v))throw Error("RUNTIME_CONFIG_UNAVAILABLE");return v;};
const sha=x=>createHash("sha256").update(x).digest("hex");
let access,probeId,probeNonce,root;
const fetchDrive=async(url,init={})=>{const h=new Headers(init.headers);h.set("Authorization","Bearer "+access);return fetch(url,{...init,headers:h,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000)});};
const fields="id,name,mimeType,parents,shared,trashed,appProperties,size,sha256Checksum,permissions(type,role)";
const metadata=async id=>{const r=await fetchDrive(API+"/files/"+encodeURIComponent(id)+"?fields="+encodeURIComponent(fields));if(r.status===404)return null;if(!r.ok)throw Error("PROBE_META_"+r.status);return r.json();};
const correctProbe=m=>m&&m.id===probeId&&m.parents?.length===1&&m.parents[0]===root&&m.shared===false&&!m.trashed&&m.mimeType==="application/json"&&m.appProperties?.abdfKind==="abdf-infra-atomic-probe-v1"&&m.appProperties?.probeNonce===probeNonce&&!(m.permissions||[]).some(p=>p.type!=="user"||p.role!=="owner");
async function removeProbe(){
 const m=await metadata(probeId);if(m===null)return true;
 if(!correctProbe(m))throw Error("PROBE_CLEANUP_SCOPE");
 const r=await fetchDrive(API+"/files/"+encodeURIComponent(probeId),{method:"DELETE"});
 return r.ok&&!await metadata(probeId);
}
try{
 if(!allowed.has(mode)||process.env.VERCEL!=="1"||process.env.ABDF_D02_BOOTSTRAP_ONESHOT!=="20261204-abdf-atomic-v2")throw Error("CLOUD_PREFLIGHT_GATE");
 const student=need("ABDF_STUDENT_ID");root=need("GOOGLE_DRIVE_FOLDER_ID");
 if(!/^[a-f0-9-]{36}$/i.test(student)||!/^[A-Za-z0-9_-]{5,200}$/.test(root)||await privateRoot()!==root)throw Error("PRIVATE_ROOT_GATE");
 const state=await listD02(student);
 report.legacyOrCurrentHead=state.head;report.writeMode=state.writeMode;
 if(mode==="verify"){
  if(state.writeMode!=="atomic-v2"||!process.env.ABDF_D02_ATOMIC_ANCHOR_JSON)throw Error("ANCHOR_NOT_ACTIVE");
  report.anchorSha256=sha(JSON.stringify(JSON.parse(process.env.ABDF_D02_ATOMIC_ANCHOR_JSON)));
  report.status="PASS_ANCHOR_READ_ONLY_VERIFY";
 }else{
  if(process.env.ABDF_D02_ATOMIC_ANCHOR_JSON||state.writeMode!=="anchor-required")throw Error("ANCHOR_ALREADY_PRESENT_NO_REPLACEMENT");
  const oauth=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:need("GOOGLE_DRIVE_CLIENT_ID"),client_secret:need("GOOGLE_DRIVE_CLIENT_SECRET"),refresh_token:need("GOOGLE_DRIVE_REFRESH_TOKEN"),grant_type:"refresh_token"}),redirect:"error",signal:AbortSignal.timeout(20000)});
  if(!oauth.ok)throw Error("AUTHORIZED_PROVIDER_"+oauth.status);access=(await oauth.json()).access_token;if(typeof access!=="string"||!access)throw Error("AUTHORIZED_PROVIDER_NO_TOKEN");
  const generated=await fetchDrive(API+"/files/generateIds?count=1&space=drive&type=files");if(!generated.ok)throw Error("RESERVATION_"+generated.status);
  probeId=(await generated.json()).ids?.[0];if(!/^[A-Za-z0-9_-]{5,200}$/.test(probeId||"")||await metadata(probeId))throw Error("PROBE_ID_GATE");
  probeNonce=randomUUID();
  const payloads=["first","second"].map(which=>JSON.stringify({kind:"synthetic-storage-atomicity-probe",nonce:probeNonce,which}));
  const submit=async content=>{
   const boundary="abdf-probe-"+randomUUID(),m={id:probeId,name:"abdf-atomic-storage-probe-"+probeNonce+".json",mimeType:"application/json",parents:[root],appProperties:{abdfKind:"abdf-infra-atomic-probe-v1",probeNonce}};
   const body="--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+JSON.stringify(m)+"\r\n--"+boundary+"\r\nContent-Type: application/json\r\n\r\n"+content+"\r\n--"+boundary+"--\r\n";
   return(await fetchDrive(UPLOAD+"/files?uploadType=multipart&fields="+encodeURIComponent(fields),{method:"POST",headers:{"Content-Type":"multipart/related; boundary="+boundary},body})).status;
  };
  const settled=await Promise.allSettled(payloads.map(submit)),statuses=settled.map(r=>r.status==="fulfilled"?r.value:0);
  report.probe={statuses,private:false,exactWinner:false,cleaned:false,pedagogicalData:false};
  const m=await metadata(probeId);
  if(!correctProbe(m)||statuses.filter(s=>s>=200&&s<300).length!==1||statuses.filter(s=>s===409).length!==1)throw Error("REAL_PROVIDER_COLLISION_GATE");
  const read=await fetchDrive(API+"/files/"+encodeURIComponent(probeId)+"?alt=media");if(!read.ok)throw Error("PROBE_READ_"+read.status);
  const b=Buffer.from(await read.arrayBuffer()),winner=payloads[statuses.findIndex(s=>s>=200&&s<300)];
  if(b.toString("utf8")!==winner||Number(m.size)!==b.length||(m.sha256Checksum!==undefined&&m.sha256Checksum!==sha(b)))throw Error("PROBE_READBACK_GATE");
  report.probe.private=true;report.probe.exactWinner=true;report.probe.sha256=sha(b);
  report.probe.cleaned=await removeProbe();if(!report.probe.cleaned)throw Error("PROBE_CLEANUP_GATE");
  const anchor=await reserveD02Anchor(student,state.head);
  if(Object.keys(anchor).sort().join(",")!=="firstSlot,legacyDigest,legacyHead,scopeSha256,version")throw Error("DERIVED_ANCHOR_SHAPE");
  report.anchorSha256=sha(JSON.stringify(anchor));report.status="PASS_PROVIDER_RESERVATION";
  // Only derived config; raw root/student IDs and credentials never emitted.
  console.log("ABDF_D02_DERIVED_ANCHOR_BASE64:"+Buffer.from(JSON.stringify(anchor)).toString("base64"));
 }
}catch(e){
 report.status="BLOCKED_OR_FAILED";report.reason=typeof e?.message==="string"&&/^[A-Z0-9_]{4,100}$/.test(e.message)?e.message:"OPERATION_NOT_CONFIRMED";
 if(probeId&&probeNonce&&access&&report.probe&&!report.probe.cleaned){try{report.probe.cleaned=await removeProbe();}catch{report.probe.cleaned=false;}}
 process.exitCode=1;
}
console.log("ABDF_D02_BOOTSTRAP_REPORT:"+JSON.stringify(report));
