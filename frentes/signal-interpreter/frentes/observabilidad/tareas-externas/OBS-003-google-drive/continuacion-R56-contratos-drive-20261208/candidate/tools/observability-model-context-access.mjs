// OBS-003 successor: explicit same-app authorized Drive reads, no GitHub writes.
// Never extract browser tokens or request additional scopes here. The caller supplies
// an already-authorized same-app token via a protected process environment.
import {createHash,randomUUID} from "node:crypto";
import {pathToFileURL} from "node:url";
const DRIVE="https://www.googleapis.com/drive/v3",UPLOAD="https://www.googleapis.com/upload/drive/v3",USERINFO="https://openidconnect.googleapis.com/v1/userinfo";
const DEVELOPER_EMAIL="the.willfreeman@gmail.com",FIELDS="id,name,parents,mimeType,trashed,ownedByMe,shared,appProperties,sha256Checksum,createdTime,size";
const sha=x=>createHash("sha256").update(x).digest("hex");
const okId=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{10,128}$/.test(x);
const okSha=x=>typeof x==="string"&&/^[a-f0-9]{64}$/i.test(x);
const okBatch=x=>typeof x==="string"&&/^batch-[a-f0-9-]{36}$/i.test(x);
const okRead=x=>typeof x==="string"&&/^context-[a-f0-9-]{36}$/i.test(x);
const MAX=8*1024*1024;
function ensure(v,why){if(!v)throw Error(why);}
function privateFile(f){return f?.ownedByMe===true&&f.shared===false&&f.trashed!==true&&okId(f.id);}
function transport(token){
  ensure(typeof token==="string"&&token.length>20,"authorized same-app grant required");
  return async (url,opts={})=>{
    ensure([DRIVE,UPLOAD,USERINFO].some(p=>url===p||url.startsWith(p+"/")||url.startsWith(p+"?")),"unapproved destination");
    const r=await fetch(url,{...opts,headers:{...(opts.headers||{}),Authorization:"Bearer "+token},redirect:"error",signal:AbortSignal.timeout(15000),cache:"no-store"});
    ensure(r.ok,"drive-request-failed-"+r.status);
    if(opts.raw){const size=Number(r.headers.get("content-length"));ensure(!Number.isFinite(size)||size<=MAX,"record-too-large");return await r.text();}
    return r.json();
  };
}
async function meta(req,id){ensure(okId(id),"invalid-id");const f=await req(DRIVE+"/files/"+encodeURIComponent(id)+"?fields="+encodeURIComponent(FIELDS));ensure(f.id===id,"file-identity");return f;}
async function verifyFolder(req,id,kind){const f=await meta(req,id);ensure(privateFile(f)&&f.mimeType==="application/vnd.google-apps.folder"&&f.appProperties?.siFolder===kind,"private-folder-mismatch");return f;}
async function verifyAncestry(req,parent){
  const e=await verifyFolder(req,parent,"events-v1");ensure(e.parents?.length===1,"events-parent");
  const o=await verifyFolder(req,e.parents[0],"observability-v1");ensure(o.parents?.length===1,"observability-parent");
  await verifyFolder(req,o.parents[0],"root-v1");
}
async function readExact(req,parent,id,digest,kind){
  ensure(okSha(digest),"expected-sha-required");const f=await meta(req,id);
  ensure(privateFile(f)&&f.mimeType==="application/json"&&f.parents?.length===1&&f.parents[0]===parent&&f.appProperties?.siKind===kind&&f.sha256Checksum?.toLowerCase()===digest.toLowerCase()&&Number.isSafeInteger(Number(f.size))&&Number(f.size)>=2&&Number(f.size)<=MAX&&Number.isFinite(Date.parse(f.createdTime)),"source-metadata-mismatch");
  const raw=await req(DRIVE+"/files/"+encodeURIComponent(id)+"?alt=media",{raw:true});
  ensure(Buffer.byteLength(raw)===Number(f.size)&&sha(raw)===digest.toLowerCase(),"source-content-mismatch");
  return {file:f,body:JSON.parse(raw),sha256:digest.toLowerCase()};
}
export async function verifyContextSource(req,parent,id,digest){
  const r=await readExact(req,parent,id,digest,"observation-v1"),b=r.body;
  ensure(["signal-interpreter-drive-observation-batch/v1","signal-interpreter-drive-observation-batch/v3"].includes(b?.schema)&&okBatch(b.batchId)&&b.batchId===r.file.appProperties.logicalId&&Array.isArray(b.events)&&b.events.length>=1&&b.events.length<=200,"source-batch-mismatch");
  return r;
}
async function findLogical(req,parent,kind,logicalId){
  ensure(okRead(logicalId)||/^context-[a-f0-9-]{36}-ack$/i.test(logicalId),"logical-id");
  const q="'"+parent+"' in parents and trashed = false and appProperties has { key='siKind' and value='"+kind+"' } and appProperties has { key='logicalId' and value='"+logicalId+"' }";
  const r=await req(DRIVE+"/files?spaces=drive&pageSize=2&fields="+encodeURIComponent("nextPageToken,incompleteSearch,files("+FIELDS+")")+"&q="+encodeURIComponent(q));
  ensure(!r.nextPageToken&&!r.incompleteSearch&&Array.isArray(r.files)&&r.files.length<=1,"ambiguous-context-receipt");return r.files[0]||null;
}
async function writeVerified(req,parent,kind,logicalId,body){
  const raw=JSON.stringify(body),digest=sha(raw);let prior=await findLogical(req,parent,kind,logicalId);
  if(prior){const p=await readExact(req,parent,prior.id,digest,kind);ensure(p.file.appProperties.logicalId===logicalId,"existing-receipt-identity");return {fileId:p.file.id,sha256:digest,verified:true};}
  const g=await req(DRIVE+"/files/generateIds?count=1&space=drive"),id=g.ids?.[0];ensure(okId(id),"receipt-id");
  const metadata={id,name:logicalId+".json",mimeType:"application/json",parents:[parent],appProperties:{siKind:kind,logicalId}};
  const boundary="si_"+randomUUID().replace(/-/g,""),multipart="--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+JSON.stringify(metadata)+"\r\n--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+raw+"\r\n--"+boundary+"--\r\n";
  await req(UPLOAD+"/files?uploadType=multipart&fields="+encodeURIComponent(FIELDS),{method:"POST",headers:{"Content-Type":"multipart/related; boundary="+boundary},body:multipart});
  const p=await readExact(req,parent,id,digest,kind);ensure(p.file.appProperties.logicalId===logicalId,"receipt-identity");
  prior=await findLogical(req,parent,kind,logicalId);ensure(prior?.id===id,"receipt-duplicate");return {fileId:id,sha256:digest,verified:true};
}
export async function constructorContext({mode,parent,fileId,digest,subject,token,confirm=false,request}){
  ensure(["read","ack"].includes(mode)&&okId(parent)&&okId(fileId)&&okSha(digest)&&typeof subject==="string"&&subject.length>0,"explicit-context-locator-and-subject-required");
  ensure(mode!=="ack"||confirm===true,"explicit-model-read-ack-required");
  const req=request||transport(token);
  const who=await req(USERINFO);ensure(who.email_verified===true&&String(who.email).toLowerCase()===DEVELOPER_EMAIL&&String(who.sub)===subject,"developer-subject-mismatch");
  await verifyAncestry(req,parent);const subjectSha256=sha(subject);
  if(mode==="read"){
    const source=await verifyContextSource(req,parent,fileId,digest),readId="context-"+randomUUID();
    const proof={schema:"observability-model-context-read/v1",readId,subjectSha256,sourceFileId:fileId,sourceSha256:source.sha256,sourceBatchId:source.body.batchId};
    const receipt=await writeVerified(req,parent,"model-context-read-v1",readId,proof);
    // A read receipt is NOT model access. The calling constructor must actually
    // receive/review this response and explicitly acknowledge that read.
    return {status:"VERIFIED_CONTEXT_READ_AWAITING_ACK",context:source.body,readReceipt:receipt};
  }
  const proof=await readExact(req,parent,fileId,digest,"model-context-read-v1"),p=proof.body;
  ensure(p.schema==="observability-model-context-read/v1"&&p.subjectSha256===subjectSha256&&okRead(p.readId)&&p.readId===proof.file.appProperties.logicalId&&okId(p.sourceFileId)&&okSha(p.sourceSha256)&&okBatch(p.sourceBatchId),"read-receipt-mismatch");
  const source=await verifyContextSource(req,parent,p.sourceFileId,p.sourceSha256);ensure(source.body.batchId===p.sourceBatchId&&Date.parse(source.file.createdTime)<=Date.parse(proof.file.createdTime),"read-source-mismatch");
  const ack={schema:"observability-model-context-access/v2",actor:"constructor-model",action:"context-enrichment",acknowledged:true,subjectSha256,readId:p.readId,readFileId:fileId,readSha256:proof.sha256,sourceFileId:p.sourceFileId,sourceSha256:p.sourceSha256,sourceBatchId:p.sourceBatchId};
  const receipt=await writeVerified(req,parent,"model-context-access-v1",p.readId+"-ack",ack);
  return {status:"MODEL_CONTEXT_ACCESS_RECORDED",receipt,sourceBatchId:p.sourceBatchId,sourceSha256:p.sourceSha256};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [mode,parent,fileId,digest,flag,...extra]=process.argv.slice(2);
  try{
    ensure(extra.length===0&&(mode==="read"?flag===undefined:mode==="ack"&&flag==="--confirm-model-read"),"usage: read <events-folder-id> <file-id> <sha256> | ack <events-folder-id> <read-receipt-id> <sha256> --confirm-model-read");
    const result=await constructorContext({mode,parent,fileId,digest,subject:process.env.SI_DRIVE_CONTEXT_SUBJECT,token:process.env.SI_DRIVE_CONTEXT_TOKEN,confirm:flag==="--confirm-model-read"});
    console.log(JSON.stringify(result));
  }catch(e){console.error("MODEL_CONTEXT_ACCESS_NOT_RECORDED "+String(e.message).replace(/[^a-zA-Z0-9 _-]/g,"").slice(0,180));process.exitCode=1;}
}
