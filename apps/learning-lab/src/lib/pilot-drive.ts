import {createHash,createHmac,randomBytes,createCipheriv,createDecipheriv,timingSafeEqual} from "node:crypto";
import {normalizeD02,prepareD02,resolveD02,replayD02,studentD02Report,D02Invalid,D02Conflict} from "./d02-review.mjs";
import {pcmWaveDuration} from "./d02-practice-duration.mjs";
import {oggOpusDuration,webmOpusDuration} from "./d02-opus-duration.mjs";
import {currentPlanDecision,conversationState} from "./pilot-conversation.mjs";
import {GOAL_PROVENANCE,GOAL_PRIORITY,GOAL_DIMENSIONS} from "./pilot-goal-core.mjs";
import {INITIAL_TASK,isFreeCaptureTask} from "./pilot-practice-task.ts";
import {projectCorpusInventory} from "./pilot-corpus-inventory.mjs";

const API="https://www.googleapis.com/drive/v3";
const UPLOAD="https://www.googleapis.com/upload/drive/v3";
const FIELDS="id,name,mimeType,size,parents,shared,trashed,appProperties,createdTime,sha256Checksum,permissions(type,role)";
const FOLDER="application/vnd.google-apps.folder";
export const PILOT_MAX=25*1024*1024;
export const PILOT_CHUNK=1024*1024;
export const NOTICE="abdf-pilot-audio-v1";
export const TASK=INITIAL_TASK;
const practiceTaskOK=(v:string)=>isFreeCaptureTask(v)||/^plan-[A-Za-z0-9_-]{5,95}$/.test(v);
const practiceAgreementOK=(v:unknown)=>typeof v==="string"&&/^[A-Za-z0-9_-]{5,95}$/.test(v);
function practiceBindingOK(task:string,agreement:unknown){return practiceTaskOK(task)&&(agreement===undefined||(!isFreeCaptureTask(task)&&practiceAgreementOK(agreement)));}
const KIND="abdf-practice-v1";
type Props=Record<string,string>;
type Meta={id:string;name:string;mimeType:string;size?:string;parents?:string[];shared?:boolean;trashed?:boolean;appProperties?:Props;createdTime?:string;sha256Checksum?:string;permissions?:{type:string;role:string}[]};
export type Sample={id:string;draftId:string;studentId:string;mimeType:string;sizeBytes:number;sha256:string;createdAt:string;task:string;planAgreementId?:string};
type Init={draftId:string;studentId:string;mimeType:string;sizeBytes:number;sha256:string;noticeVersion:string;recording:boolean;storage:boolean;task?:string;planAgreementId?:string};
type Ticket={id:string;root:string;location:string;studentId:string;draftId:string;mimeType:string;sizeBytes:number;sha256:string;exp:number;history?:HistoryContext;task?:string;planAgreementId?:string};
const idOK=(v:string)=>/^[A-Za-z0-9_-]{5,200}$/.test(v);
const uuidOK=(v:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const hashOK=(v:string)=>/^[a-f0-9]{64}$/.test(v);
const mimeSet=new Set(["audio/webm","audio/mp4","audio/mpeg","audio/wav","audio/x-wav","audio/ogg","audio/flac","audio/aac","audio/x-m4a","audio/aiff","audio/x-aiff","audio/3gpp","audio/3gpp2","audio/x-flac","video/mp4"]);
export function normalizeAudioMime(v:string){const m=v.split(";")[0].trim().toLowerCase();return mimeSet.has(m)?m:null;}
export function supportedAudioHeader(b:Buffer,m:string):boolean{
 if(b.length<12)return false;
 const a=(start:number,end:number)=>b.subarray(start,end).toString("ascii");
 if(m==="audio/webm")return b.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3]));
 if(m==="audio/ogg")return a(0,4)==="OggS";
 if(m==="audio/wav"||m==="audio/x-wav")return a(0,4)==="RIFF"&&a(8,12)==="WAVE";
 if(m==="audio/aiff"||m==="audio/x-aiff")return a(0,4)==="FORM"&&["AIFF","AIFC"].includes(a(8,12));
 if(m==="audio/flac"||m==="audio/x-flac")return a(0,4)==="fLaC";
 if(m==="audio/mpeg"||m==="audio/aac")return a(0,3)==="ID3"||(b[0]===255&&(b[1]&0xe0)===0xe0);
 return a(4,8)==="ftyp";
}
// A complete RIFF/WAVE container is stronger than a magic header. Do not
// impose the D02 PCM duration proof on other playable WAVE codecs.
function completeWaveContainer(b:Buffer):boolean{
 if(b.length<44)return false;
 const end=b.readUInt32LE(4)+8;if(end<44||end>b.length)return false;
 let fmt=false,media=false;
 const scan=(from:number,to:number,wavl:boolean):boolean=>{
  for(let p=from;p<to;){
   if(p+8>to)return false;
   const tag=b.toString("ascii",p,p+4),n=b.readUInt32LE(p+4),start=p+8,stop=start+n,next=stop+(n%2);
   if(stop>to||next>to)return false;
   if(!wavl&&tag==="fmt "){if(fmt||n<16)return false;fmt=true;}
   if(tag==="data"&&n>0)media=true;
   if(wavl&&tag==="slnt"&&n===4&&b.readUInt32LE(start)>0)media=true;
   if(!wavl&&tag==="LIST"&&n>=4&&b.toString("ascii",start,start+4)==="wavl"&&!scan(start+4,stop,true))return false;
   p=next;
  }
  return true;
 };
 return scan(12,end,false)&&fmt&&media;
}
function env(k:string){const v=process.env[k];if(!v)throw new Error("Falta configuración de almacenamiento privado.");return v;}
export function pilotDriveConfigured(){return Boolean(process.env.GOOGLE_DRIVE_CLIENT_ID&&process.env.GOOGLE_DRIVE_CLIENT_SECRET&&process.env.GOOGLE_DRIVE_REFRESH_TOKEN&&process.env.GOOGLE_DRIVE_FOLDER_ID&&idOK(process.env.GOOGLE_DRIVE_FOLDER_ID));}
let cached:{value:string;until:number;key:string}|null=null;
let refreshing:Promise<string>|null=null;
async function accessToken(){
 const key=createHash("sha256").update(env("GOOGLE_DRIVE_CLIENT_ID")).update(env("GOOGLE_DRIVE_REFRESH_TOKEN")).digest("hex");
 if(cached&&cached.key===key&&cached.until>Date.now())return cached.value;
 if(refreshing)return refreshing;
 refreshing=(async()=>{
  const body=new URLSearchParams({client_id:env("GOOGLE_DRIVE_CLIENT_ID"),client_secret:env("GOOGLE_DRIVE_CLIENT_SECRET"),refresh_token:env("GOOGLE_DRIVE_REFRESH_TOKEN"),grant_type:"refresh_token"});
  const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body,cache:"no-store",redirect:"error"});
  if(!r.ok)throw new Error("Google OAuth no autorizó el almacenamiento ("+r.status+").");
  const d=await r.json() as {access_token?:string;expires_in?:number};
  if(!d.access_token)throw new Error("Google OAuth no devolvió acceso.");
  cached={value:d.access_token,key,until:Date.now()+Math.max(0,(Number(d.expires_in)||3600)-120)*1000};return d.access_token;
 })();
 try{return await refreshing;}finally{refreshing=null;}
}
async function request(url:string,init:RequestInit={},allow:number[]=[]){
 const headers=new Headers(init.headers);headers.set("Authorization","Bearer "+await accessToken());
 const r=await fetch(url,{...init,headers,cache:"no-store",redirect:"error"});
 if(!r.ok&&!allow.includes(r.status))throw new Error("El almacenamiento privado rechazó la operación ("+r.status+").");
 return r;
}
function privacy(m:Meta){return m.trashed!==true&&m.shared===false&&!(m.permissions||[]).some(p=>p.type!=="user"||p.role!=="owner");}
function privateChild(m:Meta,root:string){return privacy(m)&&Array.isArray(m.parents)&&m.parents.length===1&&m.parents[0]===root;}
export async function privateRoot(){
 if(!pilotDriveConfigured())throw new Error("Almacenamiento privado de ABDF sin configurar.");
 const root=env("GOOGLE_DRIVE_FOLDER_ID");
 const m=await(await request(API+"/files/"+encodeURIComponent(root)+"?fields="+encodeURIComponent(FIELDS))).json() as Meta;
 if(m.id!==root||m.mimeType!==FOLDER||!privacy(m))throw new Error("La carpeta del piloto no está acreditada como privada.");
 return root;
}
async function meta(id:string):Promise<Meta|null>{
 if(!idOK(id))throw new Error("Identificador inválido.");
 const r=await request(API+"/files/"+encodeURIComponent(id)+"?fields="+encodeURIComponent(FIELDS),{},[404]);
 return r.status===404?null:await r.json() as Meta;
}
function prop(key:string,value:string){
 if(!/^[A-Za-z0-9_-]+$/.test(key)||!/^[A-Za-z0-9_-]+$/.test(value))throw new Error("Filtro de almacenamiento inválido.");
 return "appProperties has { key='"+key+"' and value='"+value+"' }";
}
async function list(root:string,filters:string[]):Promise<Meta[]>{
 const found:Meta[]=[];let page="";
 for(let i=0;i<100;i++){
  const q=["'"+root+"' in parents","trashed=false",...filters].join(" and ");
  const qs=new URLSearchParams({q,pageSize:"100",fields:"nextPageToken,files("+FIELDS+")",orderBy:"createdTime desc"});if(page)qs.set("pageToken",page);
  const d=await(await request(API+"/files?"+qs)).json() as {files?:Meta[];nextPageToken?:string};
  for(const m of d.files||[]){if(!privateChild(m,root))throw new Error("Se detectó un objeto con permisos o ubicación no privados.");found.push(m);}
  if(!d.nextPageToken)return found;page=d.nextPageToken;
 }
 throw new Error("Límite de paginación del expediente; no se devuelve un listado parcial.");
}
async function newDriveId(){const d=await(await request(API+"/files/generateIds?count=1&space=drive&type=files")).json() as {ids?:string[]};const id=d.ids?.[0];if(!id||!idOK(id))throw new Error("No se pudo reservar identificador de Drive.");return id;}
function receipt(m:Meta):Sample{
 const p=m.appProperties||{};const size=Number(m.size);
 if(!idOK(m.id)||p.abdfKind!==KIND||p.committed!=="1"||!practiceBindingOK(p.task||"",p.planAgreementId)||p.notice!==NOTICE||!uuidOK(p.studentId||"")||!uuidOK(p.draftId||"")||!hashOK(p.sha256||"")||(m.sha256Checksum!==undefined&&m.sha256Checksum!==p.sha256)||!normalizeAudioMime(m.mimeType)||!Number.isSafeInteger(size)||size<=0||size>PILOT_MAX||!m.createdTime)throw new Error("Recibo de evidencia inválido.");
 return {id:m.id,draftId:p.draftId,studentId:p.studentId,mimeType:m.mimeType,sizeBytes:size,sha256:p.sha256,createdAt:m.createdTime,task:p.task,...(p.planAgreementId?{planAgreementId:p.planAgreementId}:{})};
}
function urlOK(location:string){
 try{const u=new URL(location);return u.protocol==="https:"&&u.hostname==="www.googleapis.com"&&u.port===""&&u.pathname==="/upload/drive/v3/files"&&u.searchParams.has("upload_id")&&!u.username&&!u.password;}catch{return false;}
}
function ticketKey(){const secret=env("APP_SESSION_SECRET");if(secret.length<32)throw new Error("Sesión de aplicación sin configurar.");return createHmac("sha256",secret).update("abdf:pilot-upload:v1").digest();}
function seal(t:Ticket){const iv=randomBytes(12);const c=createCipheriv("aes-256-gcm",ticketKey(),iv);const data=Buffer.concat([c.update(JSON.stringify(t)),c.final()]);return Buffer.concat([iv,c.getAuthTag(),data]).toString("base64url");}
function open(token:string,studentId:string,expected:"practice"|"history"="practice"):Ticket{
 try{
  if(token.length>8192)throw new Error();
  const b=Buffer.from(token,"base64url");if(b.length<29||b.toString("base64url")!==token)throw new Error();
  const d=createDecipheriv("aes-256-gcm",ticketKey(),b.subarray(0,12));d.setAuthTag(b.subarray(12,28));
  const t=JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]).toString("utf8")) as Ticket;
  if(t.studentId!==studentId||!uuidOK(t.draftId)||!idOK(t.id)||!idOK(t.root)||!hashOK(t.sha256)||!urlOK(t.location)||!normalizeAudioMime(t.mimeType)||!Number.isSafeInteger(t.sizeBytes)||t.sizeBytes<=0||t.sizeBytes>PILOT_MAX||!Number.isSafeInteger(t.exp)||t.exp<=Date.now())throw new Error();
  if(expected==="history"?(!historyContextOK(t.history)||!historyMimeOK(t.mimeType)||t.task!==undefined||t.planAgreementId!==undefined):(t.history!==undefined||!practiceBindingOK(t.task??TASK,t.planAgreementId)))throw new Error();return t;
 }catch{throw new Error("La sesión de carga no es válida o expiró. Reintenta desde la toma.");}
}
function validateInit(x:Init){
 if(!uuidOK(x.studentId)||!uuidOK(x.draftId)||!hashOK(x.sha256)||!Number.isSafeInteger(x.sizeBytes)||x.sizeBytes<=0||x.sizeBytes>PILOT_MAX||!normalizeAudioMime(x.mimeType)||x.noticeVersion!==NOTICE||x.recording!==true||x.storage!==true||!practiceBindingOK(x.task??TASK,x.planAgreementId))throw new Error("La muestra o el consentimiento no son válidos.");
}
export async function beginPractice(x:Init){
 validateInit(x);
 const task=x.task??TASK;
 const root=await privateRoot();
 const matches=await list(root,[prop("abdfKind",KIND),prop("studentId",x.studentId),prop("draftId",x.draftId),prop("committed","1")]);
 if(matches.length>1)throw new Error("Hay recibos duplicados; se requiere revisión del expediente.");
 if(matches.length===1){const r=receipt(matches[0]);if(r.studentId!==x.studentId||r.draftId!==x.draftId||r.sha256!==x.sha256||r.sizeBytes!==x.sizeBytes||r.mimeType!==x.mimeType||r.task!==task||r.planAgreementId!==x.planAgreementId)throw new Error("La toma existente no corresponde al reintento.");return {done:true as const,sample:r};}
 if(!isFreeCaptureTask(task)){
  const {state}=await d02Snapshot(x.studentId,root),report=studentD02Report(state);
  if(report.status!=="published"||!("planId" in report)||"plan-"+report.planId!==task||state.planDecision?.decision!=="agree"||!practiceAgreementOK(x.planAgreementId)||state.planDecision.id!==x.planAgreementId)throw new Error("La práctica requiere el acuerdo vigente exacto; no reasignes una toma anterior.");
 }
 const id=await newDriveId();
 const p:Props={abdfKind:KIND,studentId:x.studentId,draftId:x.draftId,sha256:x.sha256,committed:"0",task,notice:NOTICE,...(x.planAgreementId?{planAgreementId:x.planAgreementId}:{})};
 const r=await request(UPLOAD+"/files?uploadType=resumable&fields="+encodeURIComponent(FIELDS),{method:"POST",headers:{"Content-Type":"application/json; charset=UTF-8","X-Upload-Content-Type":x.mimeType,"X-Upload-Content-Length":String(x.sizeBytes)},body:JSON.stringify({id,name:"abdf-"+x.draftId,mimeType:x.mimeType,parents:[root],appProperties:p,description:JSON.stringify({task,...(x.planAgreementId?{planAgreementId:x.planAgreementId}:{}),recordingConsent:true,storageConsent:true,externalProcessingConsent:false,notice:NOTICE,acceptedAt:new Date().toISOString()})})});
 const location=r.headers.get("Location");
 if(!location||!urlOK(location))throw new Error("Drive no devolvió una sesión de carga válida.");
 return {done:false as const,token:seal({id,root,location,studentId:x.studentId,draftId:x.draftId,mimeType:x.mimeType,sizeBytes:x.sizeBytes,sha256:x.sha256,exp:Date.now()+2*60*60*1000,task,...(x.planAgreementId?{planAgreementId:x.planAgreementId}:{})}),nextOffset:0,chunkBytes:PILOT_CHUNK};
}
function assertPracticeTicket(t:Ticket,m:Meta){
 const p=m.appProperties||{};
 if(m.id!==t.id||!privateChild(m,t.root)||p.abdfKind!==KIND||p.studentId!==t.studentId||p.draftId!==t.draftId||p.sha256!==t.sha256||p.task!==(t.task??TASK)||p.planAgreementId!==t.planAgreementId||p.notice!==NOTICE||m.mimeType!==t.mimeType||Number(m.size)!==t.sizeBytes)throw new Error("La evidencia recibida no corresponde a la toma autorizada.");
 return p;
}
async function finalize(t:Ticket,m:Meta){
 const p=assertPracticeTicket(t,m);
 if(p.committed==="1")return {done:true as const,sample:receipt(m)};
 const r=await request(API+"/files/"+encodeURIComponent(t.id)+"?alt=media");
 const bytes=Buffer.from(await r.arrayBuffer());
 if(bytes.length!==t.sizeBytes||createHash("sha256").update(bytes).digest("hex")!==t.sha256||!supportedAudioHeader(bytes,t.mimeType))throw new Error("No se acreditó integridad o formato de la muestra. No se publicó.");
 if((t.mimeType==="audio/wav"||t.mimeType==="audio/x-wav")&&!completeWaveContainer(bytes))throw new Error("No se acreditó integridad del contenedor WAV. No se publicó.");
 const after=await(await request(API+"/files/"+encodeURIComponent(t.id)+"?fields="+encodeURIComponent(FIELDS),{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({appProperties:{...p,committed:"1"}})})).json() as Meta;
 assertPracticeTicket(t,after);
 return {done:true as const,sample:receipt(after)};
}
function offset(r:Response,total:number){
 const range=r.headers.get("Range");if(!range)return 0;
 const m=/^bytes=0-(\d+)$/.exec(range);const n=m?Number(m[1])+1:NaN;
 if(!Number.isSafeInteger(n)||n<0||n>=total||n%(256*1024)!==0)throw new Error("Drive devolvió un rango de carga no válido.");return n;
}
async function inspectResponse(t:Ticket,r:Response){
 if(r.status===308)return {done:false as const,nextOffset:offset(r,t.sizeBytes)};
 if(r.status===404||r.status===410){const existing=await meta(t.id);if(existing&&(Number(existing.size)===t.sizeBytes||existing.appProperties?.committed==="1"))return finalize(t,existing);throw new Error("La carga expiró. Reintenta desde la toma.");}
 if(!r.ok)throw new Error("Drive no confirmó el bloque ("+r.status+").");
 const m=await meta(t.id);if(!m)throw new Error("Falta confirmación de persistencia de Drive.");return finalize(t,m);
}
export async function practiceUploadStatus(token:string,studentId:string){
 const t=open(token,studentId);if(await privateRoot()!==t.root)throw new Error("La carpeta autorizada cambió.");
 const existing=await meta(t.id);if(existing&&(Number(existing.size)===t.sizeBytes||existing.appProperties?.committed==="1"))return finalize(t,existing);
 const r=await fetch(t.location,{method:"PUT",headers:{"Content-Length":"0","Content-Range":"bytes */"+t.sizeBytes},body:new Uint8Array(0),cache:"no-store",redirect:"manual"});
 return inspectResponse(t,r);
}
export async function practiceUploadChunk(token:string,studentId:string,start:number,bytes:Buffer){
 const t=open(token,studentId);if(await privateRoot()!==t.root)throw new Error("La carpeta autorizada cambió.");
 if(!Number.isSafeInteger(start)||start<0||start%(256*1024)!==0||bytes.length<=0||bytes.length>PILOT_CHUNK||start+bytes.length>t.sizeBytes||(start+bytes.length<t.sizeBytes&&bytes.length%(256*1024)!==0))throw new Error("Bloque no válido.");
 const existing=await meta(t.id);if(existing&&(Number(existing.size)===t.sizeBytes||existing.appProperties?.committed==="1"))return finalize(t,existing);
 const r=await fetch(t.location,{method:"PUT",headers:{"Content-Type":t.mimeType,"Content-Length":String(bytes.length),"Content-Range":"bytes "+start+"-"+(start+bytes.length-1)+"/"+t.sizeBytes},body:new Uint8Array(bytes),cache:"no-store",redirect:"manual"});
 return inspectResponse(t,r);
}
export async function listPractice(studentId:string){
 if(!uuidOK(studentId))throw new Error("No existe asignación estudiantil válida.");
 const root=await privateRoot();
 const rows=await list(root,[prop("abdfKind",KIND),prop("studentId",studentId),prop("committed","1")]);
 if(rows.some(m=>!privateChild(m,root)))throw new Error("La privacidad de una muestra indexada no está acreditada.");
 const samples=rows.map(receipt);
 if(samples.some(s=>s.studentId!==studentId))throw new Error("La evidencia recuperada no pertenece al expediente autorizado.");
 if(new Set(samples.map(s=>s.draftId)).size!==samples.length||new Set(samples.map(s=>s.id)).size!==samples.length)throw new Error("Expediente con duplicados; requiere revisión.");
 return samples;
}
export async function practiceAudio(id:string,studentId:string,range:string|null){
 if(!uuidOK(studentId))return new Response(null,{status:404});
 const root=await privateRoot();const m=await meta(id);
 if(!m||m.id!==id||!privateChild(m,root)||m.appProperties?.studentId!==studentId||m.appProperties?.abdfKind!==KIND||m.appProperties?.committed!=="1")return new Response(null,{status:404});
 const s=receipt(m);const headers:Record<string,string>={};if(range){if(!/^bytes=(?:\d+-\d*|-\d+)$/.test(range))return new Response(null,{status:416});headers.Range=range;}
 const r=await request(API+"/files/"+encodeURIComponent(s.id)+"?alt=media",{headers},[416]);
 const out=new Headers({"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Type":s.mimeType,"Content-Disposition":"inline","Accept-Ranges":"bytes"});
 for(const k of ["content-range","content-length"])if(r.headers.has(k))out.set(k,r.headers.get(k)!);
 return new Response(r.body,{status:r.status,headers:out});
}
type Role="owner"|"student"|`student-${string}`;
const credentialFilters=(role:Role)=>[prop("abdfKind","abdf-credential-v1"),prop("accountRole",role)];
export async function readPilotCredential(role:Role):Promise<unknown|null>{
 const root=await privateRoot();const rows=await list(root,credentialFilters(role));
 if(rows.length>1)throw new Error("Hay credenciales duplicadas; acceso suspendido.");
 if(!rows.length)return null;
 const m=rows[0];if(m.mimeType!=="application/json"||!Number.isSafeInteger(Number(m.size))||Number(m.size)<1||Number(m.size)>16384)throw new Error("Credencial persistente inválida.");
 return await(await request(API+"/files/"+encodeURIComponent(m.id)+"?alt=media")).json();
}
export async function writePilotCredential(role:Role,value:unknown){
 const root=await privateRoot();const rows=await list(root,credentialFilters(role));
 if(rows.length>1)throw new Error("Hay credenciales duplicadas; no se modificaron.");
 const id=rows[0]?.id;const metadata=id?{name:"abdf-credential-"+role+".json",mimeType:"application/json"}:{name:"abdf-credential-"+role+".json",mimeType:"application/json",parents:[root],appProperties:{abdfKind:"abdf-credential-v1",accountRole:role}};
 const boundary="abdf"+randomBytes(18).toString("hex");const json=JSON.stringify(value);
 const body="--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+JSON.stringify(metadata)+"\r\n--"+boundary+"\r\nContent-Type: application/json\r\n\r\n"+json+"\r\n--"+boundary+"--\r\n";
 const m=await(await request(UPLOAD+"/files"+(id?"/"+encodeURIComponent(id):"")+"?uploadType=multipart&fields="+encodeURIComponent(FIELDS),{method:id?"PATCH":"POST",headers:{"Content-Type":"multipart/related; boundary="+boundary},body})).json() as Meta;
 if(!privateChild(m,root)||m.appProperties?.abdfKind!=="abdf-credential-v1"||m.appProperties?.accountRole!==role)throw new Error("No se acreditó la privacidad de la credencial.");
 const read=await readPilotCredential(role);
 if(JSON.stringify(read)!==json)throw new Error("No se acreditó persistencia de la nueva credencial.");
}


// ABDF V1: immutable, explicitly shared pedagogical exchanges. No AI inference.
const EXCHANGE_KIND="abdf-exchange-v1",HISTORICAL_EXCHANGE_KIND="abdf-history-feedback-v1";
export type HistoricalFeedbackSource={sessionId:string;sequence:number;sha256:string;startMs:number;endMs:number;speaker:"student"|"teacher"|"unknown";attribution:"teacher-listened"|"unresolved"};
export type ExchangeInput=
 |{kind:"word";requestId:string;sampleId:string|null;word:string;context:string}
 |{kind:"vocabulary-entry";requestId:string;sampleId:null;author:"owner";term:string;note:string;sourceWordId:string|null}
 |{kind:"feedback";requestId:string;sampleId:string;observation:string;nextStep:string;action:"continue"|"more-evidence"}
 |{kind:"history-feedback";requestId:string;sampleId:string;history:HistoricalFeedbackSource;reviewed:true;observation:string;nextStep:string;action:"continue"|"more-evidence"}
 |{kind:"message";requestId:string;sampleId:null;sender:"owner"|"student";text:string}
 |{kind:"read-receipt";requestId:string;sampleId:null;reader:"owner"|"student";messageIds:string[]}
 |{kind:"plan-decision";requestId:string;sampleId:null;planId:string;baseDecisionId:string|null;decision:"agree"|"request-change";note:string};
export type Exchange=ExchangeInput&{id:string;studentId:string;createdAt:string};
export type PublishedPlanDecision=Pick<Extract<Exchange,{kind:"plan-decision"}>,"id"|"planId"|"decision"|"note"|"requestId">;
export class ExchangeConflict extends Error{}
export class ExchangeInvalid extends Error{}
const boundedText=(v:unknown,min:number,max:number):string=>{
 if(typeof v!=="string")throw new ExchangeInvalid("Texto requerido.");
 const t=v.trim();if(t.length<min||t.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(t))throw new ExchangeInvalid("Texto fuera de límites.");
 return t;
};
function exchangeInput(v:unknown):ExchangeInput{
 if(!v||typeof v!=="object"||Array.isArray(v))throw new ExchangeInvalid("Solicitud inválida.");
 const p=v as Record<string,unknown>;const requestId=String(p.requestId||"").toLowerCase();
 if(!uuidOK(requestId))throw new ExchangeInvalid("Identificador de solicitud inválido.");
 const sampleId=p.sampleId===null||p.sampleId===undefined||p.sampleId===""?null:p.sampleId;
 if(sampleId!==null&&(typeof sampleId!=="string"||!idOK(sampleId)))throw new ExchangeInvalid("Muestra inválida.");
 if(p.kind==="message"&&sampleId===null&&(p.sender==="owner"||p.sender==="student"))return{kind:"message",requestId,sampleId:null,sender:p.sender,text:boundedText(p.text,1,2000)};
 if(p.kind==="read-receipt"&&sampleId===null&&(p.reader==="owner"||p.reader==="student")&&Array.isArray(p.messageIds)&&p.messageIds.length>=1&&p.messageIds.length<=50&&p.messageIds.every(x=>typeof x==="string"&&idOK(x))&&new Set(p.messageIds).size===p.messageIds.length)return{kind:"read-receipt",requestId,sampleId:null,reader:p.reader,messageIds:[...p.messageIds].sort()};
 if(p.kind==="plan-decision"&&sampleId===null&&typeof p.planId==="string"&&idOK(p.planId)&&(p.baseDecisionId===null||typeof p.baseDecisionId==="string"&&idOK(p.baseDecisionId))&&(p.decision==="agree"||p.decision==="request-change"))return{kind:"plan-decision",requestId,sampleId:null,planId:p.planId,baseDecisionId:p.baseDecisionId,decision:p.decision,note:boundedText(p.note??"",p.decision==="agree"?0:3,1200)};
 if(p.kind==="word")return{kind:"word",requestId,sampleId,word:boundedText(p.word,1,120),context:boundedText(p.context??"",0,500)};
 if(p.kind==="vocabulary-entry"&&sampleId===null&&p.author==="owner"&&(p.sourceWordId===null||typeof p.sourceWordId==="string"&&idOK(p.sourceWordId)))return{kind:"vocabulary-entry",requestId,sampleId:null,author:"owner",term:boundedText(p.term,1,120),note:boundedText(p.note??"",0,500),sourceWordId:p.sourceWordId};
 if(p.kind==="feedback"&&sampleId&&(p.action==="continue"||p.action==="more-evidence"))return{kind:"feedback",requestId,sampleId,observation:boundedText(p.observation,1,1800),nextStep:boundedText(p.nextStep,1,600),action:p.action};
 if(p.kind==="history-feedback"&&sampleId&&p.reviewed===true&&(p.action==="continue"||p.action==="more-evidence")&&p.history&&typeof p.history==="object"){
  const h=p.history as Record<string,unknown>;
  if(typeof h.sessionId!=="string"||!idOK(h.sessionId)||!historySequenceOK(h.sequence)||typeof h.sha256!=="string"||!hashOK(h.sha256)||typeof h.startMs!=="number"||!Number.isSafeInteger(h.startMs)||h.startMs<0||typeof h.endMs!=="number"||!Number.isSafeInteger(h.endMs)||h.endMs<=h.startMs)throw new ExchangeInvalid("Intervalo o fuente histórica inválidos.");
  if(h.speaker!=="student"&&h.speaker!=="teacher"&&h.speaker!=="unknown")throw new ExchangeInvalid("Indica si el hablante está identificado.");
  const attribution=h.speaker==="unknown"?"unresolved":"teacher-listened";
  if(h.attribution!==attribution||(h.speaker!=="student"&&p.action!=="more-evidence"))throw new ExchangeInvalid("No atribuyas desempeño individual sin identificar al estudiante.");
  return{kind:"history-feedback",requestId,sampleId,history:{sessionId:h.sessionId,sequence:h.sequence,sha256:h.sha256,startMs:h.startMs,endMs:h.endMs,speaker:h.speaker,attribution},reviewed:true,observation:boundedText(p.observation,1,1800),nextStep:boundedText(p.nextStep,1,600),action:p.action};
 }
 throw new ExchangeInvalid("Intercambio inválido.");
}
const exchangeFilters=(studentId:string,storageKind:string=EXCHANGE_KIND)=>[prop("abdfKind",storageKind),prop("studentId",studentId)];
const exchangeStorageKind=(kind:ExchangeInput["kind"])=>kind==="history-feedback"?HISTORICAL_EXCHANGE_KIND:EXCHANGE_KIND;
async function exchangeRows(root:string,studentId:string){
 const filters=(kind:string)=>exchangeFilters(studentId,kind);
 const [older,historical]=await Promise.all([list(root,filters(EXCHANGE_KIND)),list(root,filters(HISTORICAL_EXCHANGE_KIND))]);
 return [...older,...historical];
}
async function exchangeSample(root:string,studentId:string,sampleId:string){
 const m=await meta(sampleId);
 if(!m||!privateChild(m,root)||m.appProperties?.abdfKind!==KIND||m.appProperties.studentId!==studentId||m.appProperties.committed!=="1")throw new ExchangeInvalid("La muestra no pertenece al expediente asignado.");
 return receipt(m);
}
async function historyExchangeSource(root:string,studentId:string,input:Extract<ExchangeInput,{kind:"history-feedback"}>){
 const h=input.history,m=await meta(h.sessionId);
 if(!m||!privateChild(m,root)||m.appProperties?.abdfKind!==HISTORY_SESSION||m.appProperties.studentId!==studentId||m.appProperties.committed!=="1"||m.appProperties.sequence!==String(h.sequence))throw new ExchangeInvalid("La sesión no pertenece al expediente asignado.");
 const rows=await list(root,historyManifestFilters(studentId,h.sequence));
 if(rows.length!==1||rows[0].id!==h.sessionId)throw new ExchangeConflict("Sesión histórica no única.");
 const {view}=await readHistoryManifest(m,root,studentId),a=view.assets.find(x=>x.id===input.sampleId);
 if(!a||a.slot==="playback"||a.sha256!==h.sha256||h.endMs>a.durationMs)throw new ExchangeInvalid("Selecciona un intervalo válido de un original verificado, no el derivado.");
 return a;
}
async function readExchange(m:Meta,root:string,studentId:string):Promise<ExchangeRecord>{
 const p=m.appProperties||{},size=Number(m.size);
 if(!privateChild(m,root)||(p.abdfKind!==EXCHANGE_KIND&&p.abdfKind!==HISTORICAL_EXCHANGE_KIND)||p.studentId!==studentId||m.mimeType!=="application/json"||!uuidOK(p.requestId||"")||!hashOK(p.sha256||"")||!Number.isSafeInteger(size)||size<1||size>16384||!m.createdTime||!Number.isFinite(Date.parse(m.createdTime)))throw new Error("Intercambio privado inválido.");
 const r=await request(API+"/files/"+encodeURIComponent(m.id)+"?alt=media");
 const bytes=Buffer.from(await r.arrayBuffer());
 if(bytes.length!==size||createHash("sha256").update(bytes).digest("hex")!==p.sha256||(m.sha256Checksum!==undefined&&m.sha256Checksum!==p.sha256))throw new Error("Integridad del intercambio no acreditada.");
 const raw=JSON.parse(bytes.toString("utf8")),data=exchangeInput(raw),atomic=pedagogyAtomic(raw,m,root);
 if(data.requestId!==p.requestId||data.kind!==p.exchangeKind||p.abdfKind!==exchangeStorageKind(data.kind)||JSON.stringify(atomic?{...data,atomic}:data)!==bytes.toString("utf8"))throw new Error("Metadatos del intercambio no coinciden.");
 if(data.kind==="history-feedback")await historyExchangeSource(root,studentId,data);
 return{stream:"exchange",event:{...data,id:m.id,studentId,createdAt:m.createdTime},recordSha256:p.sha256,atomic};
}
function projectExchanges(result:Exchange[]){
 if(new Set(result.map(x=>x.requestId)).size!==result.length)throw new Error("Intercambios duplicados; requieren revisión.");
 conversationState(result,"student");
 const byId=new Map(result.map(x=>[x.id,x]));
 for(const item of result){if(item.kind==="vocabulary-entry"&&item.sourceWordId!==null){const src=byId.get(item.sourceWordId);if(!src||src.kind!=="word"||src.studentId!==item.studentId||Date.parse(src.createdAt)>Date.parse(item.createdAt))throw new Error("Origen del vocabulario no acreditado.");}}
 for(const plan of new Set(result.filter(x=>x.kind==="plan-decision").map(x=>x.planId)))currentPlanDecision(result,plan);
 return result.slice().sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id));
}
export async function listExchanges(studentId:string){
 if(!uuidOK(studentId))throw new ExchangeInvalid("Asignación inválida.");
 return (await pedagogyLedger(await privateRoot(),studentId)).items;
}
export async function appendExchange(studentId:string,role:"owner"|"student",value:unknown):Promise<Exchange>{
 if(!uuidOK(studentId))throw new ExchangeInvalid("Asignación inválida.");
 const raw=value as Record<string,unknown>|null;
 if(raw?.kind==="message"&&raw.sender!==undefined&&raw.sender!==role||raw?.kind==="read-receipt"&&raw.reader!==undefined&&raw.reader!==role)throw new ExchangeInvalid("No se puede suplantar al otro participante.");
 const input=exchangeInput(raw?.kind==="message"?{...raw,sender:role}:raw?.kind==="read-receipt"?{...raw,reader:role}:value);
 if((role==="owner"&&!["feedback","history-feedback","message","read-receipt","vocabulary-entry"].includes(input.kind))||(role==="student"&&!["word","message","read-receipt","plan-decision"].includes(input.kind)))throw new ExchangeInvalid("El rol no puede publicar este intercambio.");
 const root=await privateRoot(),ledger=await pedagogyLedger(root,studentId);
 if(input.kind==="history-feedback")await historyExchangeSource(root,studentId,input);else if(input.sampleId)await exchangeSample(root,studentId,input.sampleId);
 const content=JSON.stringify(input);
 const existing=ledger.items.find(e=>e.requestId===input.requestId);
 if(existing){
  if(JSON.stringify(exchangeInput(existing))!==content)throw new ExchangeConflict("La solicitud ya existe con otro contenido.");
  return existing;
 }
 if(!ledger.nextSlot)throw new ExchangeConflict("Escritura pedagógica en pausa: falta ancla de almacenamiento atómico.");
 if(input.kind==="vocabulary-entry"&&input.sourceWordId!==null&&!ledger.items.some(e=>e.id===input.sourceWordId&&e.kind==="word"&&e.studentId===studentId))throw new ExchangeInvalid("La palabra de origen no pertenece al expediente asignado.");
 if(input.kind==="read-receipt"){
  for(const messageId of input.messageIds){
   const message=ledger.items.find(x=>x.id===messageId);
   if(!message||message.kind!=="message"||message.sender===role)throw new ExchangeInvalid("Solo marca mensajes recibidos.");
  }
 }
 if(input.kind==="plan-decision"){
  const report=await listPublishedD02(studentId);
  if(report.status!=="published"||!("planId" in report)||report.planId!==input.planId)throw new ExchangeConflict("El plan publicado cambió; actualiza antes de decidir.");
  const previous=currentPlanDecision(ledger.items,input.planId);
  if(input.baseDecisionId!==(previous?.id??null))throw new ExchangeConflict("La decisión anterior cambió; actualiza.");
 }
 const committed=await commitPedagogy(root,studentId,ledger,"exchange",input);
 if(committed.record.stream!=="exchange")throw new ExchangeConflict("El registro recuperado no es un intercambio.");
 return committed.record.event;
}


// Historical formal sessions are distinct from autonomous practice.
// The owner attests prior permission; no audio is sent to an AI provider.
type HistorySlot="original-1"|"original-2"|"playback";
type HistoryContext={sequence:number;slot:HistorySlot;authorizationHash:string};
type HistoryInit={studentId:string;draftId:string;sequence:number;slot:HistorySlot;mimeType:string;sizeBytes:number;sha256:string;authorizationReference:string;recording:boolean;storage:boolean};
export type HistoryAsset={id:string;sequence:number;slot:HistorySlot;mimeType:string;sizeBytes:number;sha256:string;durationMs:number};
type HistoryAssetEntry=HistoryAsset&{name:string};
type HistoryProof={method:"original-preserved"|"exact-coded-mp3-frames";frameCount?:number;payloadSha256?:string};
type HistoryContent={sequence:number;title:string;recordedAt:string|null;authorizationReference:string;recording:true;storage:true;externalProcessing:false;assets:HistoryAssetEntry[];proof:HistoryProof};
export type HistorySession=Omit<HistoryContent,"authorizationReference">&{id:string;createdAt:string};
const HISTORY_MEDIA="abdf-history-media-v1",HISTORY_SESSION="abdf-history-session-v1";
const historySlotOK=(v:unknown):v is HistorySlot=>v==="original-1"||v==="original-2"||v==="playback";
const historySequenceOK=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=1&&v<=999999;
const historyMimeOK=(v:unknown):v is string=>v==="audio/mpeg"||v==="audio/mp4"||v==="audio/x-m4a";
function historyContextOK(h:unknown):h is HistoryContext{
 const v=h as HistoryContext;return !!v&&historySequenceOK(v.sequence)&&historySlotOK(v.slot)&&typeof v.authorizationHash==="string"&&hashOK(v.authorizationHash);
}
function historyAuthorization(v:unknown){return boundedText(v,3,400);}
function historyDate(v:unknown){
 if(v===null||v===undefined||v==="")return null;
 if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw new ExchangeInvalid("Fecha no válida; déjala vacía si no se conoce.");
 return v;
}
function historyAssetName(v:unknown){const s=boundedText(v,1,200);if(/[\\/]/.test(s))throw new ExchangeInvalid("Usa únicamente el nombre del archivo.");return s;}
// Inspect every MPEG Layer III frame; omit only the initial Xing/Info frame and file tags.
// This is a structural and coded-payload check, not a claim of perceptual decoding.
function mp3Payload(b:Buffer,combined?:ReturnType<typeof createHash>){
 let p=0;if(b.subarray(0,3).toString("ascii")==="ID3"){
  if(b.length<10||[b[6],b[7],b[8],b[9]].some(x=>x&128))throw new ExchangeInvalid("Etiqueta MP3 inválida.");
  p=10+((b[6]<<21)|(b[7]<<14)|(b[8]<<7)|b[9])+((b[5]&16)?10:0);
 }
 const digest=createHash("sha256");let count=0,frames=0,duration=0,xingFrames:number|null=null;
 while(p<b.length){
  if(b.length-p===128&&b.subarray(p,p+3).toString("ascii")==="TAG")break;
  if(p+4>b.length)throw new ExchangeInvalid("Frame MP3 truncado.");
  const h=b.readUInt32BE(p),ver=(h>>>19)&3,layer=(h>>>17)&3,bi=(h>>>12)&15,sri=(h>>>10)&3,pad=(h>>>9)&1;
  if((h>>>21)!==2047||ver===1||layer!==1||bi===0||bi===15||sri===3)throw new ExchangeInvalid("Secuencia MP3 inválida.");
  const sr=[44100,48000,32000][sri]/(ver===3?1:ver===2?2:4);
  const kb=(ver===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160])[bi];
  const len=Math.floor((ver===3?144000:72000)*kb/sr)+pad;
  if(len<24||p+len>b.length)throw new ExchangeInvalid("Frame MP3 incompleto.");
  const f=b.subarray(p,p+len),mono=((h>>>6)&3)===3,off=(ver===3?(mono?21:36):(mono?13:21))+(((h>>>16)&1)?0:2);
  const tag=f.subarray(off,off+4).toString("ascii");
  if(count===0&&(tag==="Xing"||tag==="Info")){
   if(off+8>len)throw new ExchangeInvalid("Índice MP3 incompleto.");
   const flags=f.readUInt32BE(off+4);
   if(flags&1){if(off+12>len)throw new ExchangeInvalid("Índice MP3 incompleto.");xingFrames=f.readUInt32BE(off+8);}
  }else{digest.update(f);combined?.update(f);frames++;duration+=(ver===3?1152:576)/sr;}
  count++;p+=len;
 }
 if(frames<1||!Number.isFinite(duration)||duration<=0)throw new ExchangeInvalid("MP3 sin audio.");
 if(xingFrames!==null&&xingFrames!==frames)throw new ExchangeInvalid("Índice de duración MP3 desactualizado; utiliza un derivado remultiplexado.");
 return{frames,durationMs:Math.round(duration*1000),payloadSha256:digest.digest("hex"),xingFrames};
}
type BoxInfo={kind:string;start:number;end:number};
function mediaBoxes(b:Buffer,start:number,end:number):BoxInfo[]{
 const result:BoxInfo[]=[];let p=start;
 while(p<end){
  if(p+8>end||result.length>100000)throw new ExchangeInvalid("Contenedor M4A incompleto.");
  let size=b.readUInt32BE(p),header=8;const kind=b.subarray(p+4,p+8).toString("ascii");
  if(size===1){if(p+16>end)throw new ExchangeInvalid("Caja M4A incompleta.");const extended=b.readBigUInt64BE(p+8);if(extended>BigInt(Number.MAX_SAFE_INTEGER))throw new ExchangeInvalid("Caja M4A demasiado grande.");size=Number(extended);header=16;}
  else if(size===0)size=end-p;
  if(size<header||p+size>end)throw new ExchangeInvalid("Tamaño de caja M4A inválido.");
  result.push({kind,start:p+header,end:p+size});p+=size;
 }
 return result;
}
function m4aDuration(b:Buffer){
 const top=mediaBoxes(b,0,b.length),moov=top.filter(x=>x.kind==="moov");
 if(!top.some(x=>x.kind==="ftyp")||!top.some(x=>x.kind==="mdat"&&x.end>x.start)||moov.length!==1)throw new ExchangeInvalid("M4A sin contenedor de audio completo.");
 const tracks=mediaBoxes(b,moov[0].start,moov[0].end).filter(x=>x.kind==="trak");
 const durations:number[]=[];
 for(const track of tracks){
  const mdia=mediaBoxes(b,track.start,track.end).find(x=>x.kind==="mdia");if(!mdia)throw new ExchangeInvalid("Pista M4A inválida.");
  const boxes=mediaBoxes(b,mdia.start,mdia.end),handler=boxes.find(x=>x.kind==="hdlr"),mdhd=boxes.find(x=>x.kind==="mdhd");
  if(!handler||handler.start+12>handler.end)throw new ExchangeInvalid("Pista M4A sin tipo.");
  const type=b.subarray(handler.start+8,handler.start+12).toString("ascii");
  if(type==="vide")throw new ExchangeInvalid("Se requiere audio, no una pista de video.");
  if(type!=="soun")continue;
  if(!mdhd||mdhd.start+20>mdhd.end)throw new ExchangeInvalid("Pista sin duración.");
  const version=b[mdhd.start];let scale:number,duration:number;
  if(version===0){scale=b.readUInt32BE(mdhd.start+12);duration=b.readUInt32BE(mdhd.start+16);}
  else if(version===1&&mdhd.start+32<=mdhd.end){scale=b.readUInt32BE(mdhd.start+20);duration=Number(b.readBigUInt64BE(mdhd.start+24));}
  else throw new ExchangeInvalid("Duración M4A no admitida.");
  if(!scale||!Number.isSafeInteger(duration)||duration<=0)throw new ExchangeInvalid("Duración de audio inválida.");
  durations.push(Math.round(duration*1000/scale));
 }
 if(durations.length!==1||durations[0]<1)throw new ExchangeInvalid("Se requiere una sola pista de audio M4A.");
 return durations[0];
}
export function validateHistoryMedia(b:Buffer,mime:string){if(mime==="audio/mpeg")return mp3Payload(b).durationMs;if(mime==="audio/mp4"||mime==="audio/x-m4a")return m4aDuration(b);throw new ExchangeInvalid("Formato histórico no admitido.");}
const historyAssetFilters=(id:string,h:Pick<HistoryContext,"sequence"|"slot">,sha256:string,authorizationHash:string)=>[prop("abdfKind",HISTORY_MEDIA),prop("studentId",id),prop("sequence",String(h.sequence)),prop("slot",h.slot),prop("sha256",sha256),prop("authorizationHash",authorizationHash),prop("committed","1")];
const historyManifestFilters=(id:string,sequence?:number)=>[prop("abdfKind",HISTORY_SESSION),prop("studentId",id),...(sequence===undefined?[]:[prop("sequence",String(sequence))]),prop("committed","1")];
function historyAssetReceipt(m:Meta,root:string,studentId:string):HistoryAsset{
 const p=m.appProperties||{},size=Number(m.size),sequence=Number(p.sequence),durationMs=Number(p.durationMs);
 if(!idOK(m.id)||!privateChild(m,root)||p.abdfKind!==HISTORY_MEDIA||p.studentId!==studentId||p.committed!=="1"||!historySequenceOK(sequence)||!historySlotOK(p.slot)||!hashOK(p.sha256||"")||!hashOK(p.authorizationHash||"")||!historyMimeOK(m.mimeType)||!Number.isSafeInteger(size)||size<=0||size>PILOT_MAX||!Number.isSafeInteger(durationMs)||durationMs<=0||(m.sha256Checksum!==undefined&&m.sha256Checksum!==p.sha256))throw new Error("Recibo histórico no válido.");
 return{id:m.id,sequence,slot:p.slot,mimeType:m.mimeType,sizeBytes:size,sha256:p.sha256,durationMs};
}
export async function beginHistoricalAsset(x:HistoryInit){
 if(!x||!uuidOK(x.studentId)||!uuidOK(x.draftId)||!historySequenceOK(x.sequence)||!historySlotOK(x.slot)||!historyMimeOK(x.mimeType)||!hashOK(x.sha256)||!Number.isSafeInteger(x.sizeBytes)||x.sizeBytes<=0||x.sizeBytes>PILOT_MAX||x.recording!==true||x.storage!==true)throw new ExchangeInvalid("Archivo histórico o autorización inválidos.");
 const authorizationHash=createHash("sha256").update(historyAuthorization(x.authorizationReference)).digest("hex");
 const root=await privateRoot(),h:HistoryContext={sequence:x.sequence,slot:x.slot,authorizationHash};
 const published=await list(root,historyManifestFilters(x.studentId,x.sequence));
 if(published.length>1)throw new ExchangeConflict("Hay sesiones duplicadas; requiere revisión.");
 if(published.length===1){
  const old=await readHistoryManifest(published[0],root,x.studentId),a=old.view.assets.find(a=>a.slot===x.slot);
  if(old.view.sequence!==x.sequence||!a||a.sequence!==x.sequence||a.sha256!==x.sha256||a.sizeBytes!==x.sizeBytes||a.mimeType!==x.mimeType||createHash("sha256").update(old.data.authorizationReference).digest("hex")!==authorizationHash)throw new ExchangeConflict("La sesión ya está publicada y sus originales no se reemplazan.");
  return{done:true as const,asset:a};
 }
 const rows=await list(root,historyAssetFilters(x.studentId,h,x.sha256,authorizationHash));
 if(rows.length>1)throw new ExchangeConflict("Hay archivos históricos duplicados; requiere revisión.");
 if(rows.length===1){const a=historyAssetReceipt(rows[0],root,x.studentId);if(a.sequence!==x.sequence||a.slot!==x.slot||rows[0].appProperties?.authorizationHash!==authorizationHash||a.sha256!==x.sha256||a.sizeBytes!==x.sizeBytes||a.mimeType!==x.mimeType)throw new ExchangeConflict("El original ya registrado no corresponde al reintento.");return{done:true as const,asset:a};}
 const id=await newDriveId();
 const props:Props={abdfKind:HISTORY_MEDIA,studentId:x.studentId,draftId:x.draftId,sequence:String(x.sequence),slot:x.slot,authorizationHash,sha256:x.sha256,committed:"0"};
 const r=await request(UPLOAD+"/files?uploadType=resumable&fields="+encodeURIComponent(FIELDS),{method:"POST",headers:{"Content-Type":"application/json; charset=UTF-8","X-Upload-Content-Type":x.mimeType,"X-Upload-Content-Length":String(x.sizeBytes)},body:JSON.stringify({id,name:"abdf-history-"+x.sequence+"-"+x.slot,mimeType:x.mimeType,parents:[root],appProperties:props,description:JSON.stringify({recordingAuthorizedByOwner:true,storageAuthorizedByOwner:true,externalProcessing:false,authorizationHash})})});
 const location=r.headers.get("Location");if(!location||!urlOK(location))throw new Error("Carga histórica no iniciada.");
 return{done:false as const,token:seal({id,root,location,studentId:x.studentId,draftId:x.draftId,mimeType:x.mimeType,sizeBytes:x.sizeBytes,sha256:x.sha256,exp:Date.now()+2*60*60*1000,history:h}),nextOffset:0,chunkBytes:PILOT_CHUNK};
}
function assertHistoryTicket(t:Ticket,m:Meta){
 const h=t.history,p=m.appProperties||{};
 if(!h||m.id!==t.id||!privateChild(m,t.root)||p.abdfKind!==HISTORY_MEDIA||p.studentId!==t.studentId||p.draftId!==t.draftId||p.sequence!==String(h.sequence)||p.slot!==h.slot||p.authorizationHash!==h.authorizationHash||p.sha256!==t.sha256||m.mimeType!==t.mimeType||Number(m.size)!==t.sizeBytes)throw new Error("Original histórico no corresponde a la carga.");
 return {h,p};
}
async function finalizeHistory(t:Ticket,m:Meta){
 const {h,p}=assertHistoryTicket(t,m);
 if(p.committed==="1")return{done:true as const,asset:historyAssetReceipt(m,t.root,t.studentId)};
 const bytes=Buffer.from(await(await request(API+"/files/"+encodeURIComponent(t.id)+"?alt=media")).arrayBuffer());
 if(bytes.length!==t.sizeBytes||createHash("sha256").update(bytes).digest("hex")!==t.sha256)throw new Error("Integridad del original no acreditada.");
 const durationMs=validateHistoryMedia(bytes,t.mimeType);
 if((await list(t.root,historyManifestFilters(t.studentId,h.sequence))).length)throw new ExchangeConflict("La sesión ya está publicada; no admite nuevos originales.");
 const other=await list(t.root,historyAssetFilters(t.studentId,h,t.sha256,h.authorizationHash));
 if(other.length)throw new ExchangeConflict("El original ya fue registrado; no se reemplaza.");
 const after=await(await request(API+"/files/"+encodeURIComponent(t.id)+"?fields="+encodeURIComponent(FIELDS),{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({appProperties:{...p,committed:"1",durationMs:String(durationMs)}})})).json() as Meta;
 assertHistoryTicket(t,after);
 const receipt=historyAssetReceipt(after,t.root,t.studentId);
 if(receipt.durationMs!==durationMs)throw new Error("Duración histórica no coincide con el original.");
 const found=await list(t.root,historyAssetFilters(t.studentId,h,t.sha256,h.authorizationHash));
 if(found.length!==1||found[0].id!==t.id)throw new ExchangeConflict("Registro histórico no único; requiere revisión.");
 assertHistoryTicket(t,found[0]);
 if(JSON.stringify(historyAssetReceipt(found[0],t.root,t.studentId))!==JSON.stringify(receipt))throw new Error("Comprobante histórico de lectura no coincide.");
 return{done:true as const,asset:receipt};
}
async function inspectHistory(t:Ticket,r:Response){
 if(r.status===308)return{done:false as const,nextOffset:offset(r,t.sizeBytes)};
 if(r.status===404||r.status===410){const m=await meta(t.id);if(m&&Number(m.size)===t.sizeBytes)return finalizeHistory(t,m);throw new Error("Carga histórica expirada; conserva los originales y reintenta.");}
 if(!r.ok)throw new Error("Drive no confirmó el bloque histórico.");
 const m=await meta(t.id);if(!m)throw new Error("Original aún no persistido.");
 return finalizeHistory(t,m);
}
export async function historicalUploadStatus(token:string,studentId:string){
 const t=open(token,studentId,"history");if(await privateRoot()!==t.root)throw new Error("La carpeta autorizada cambió.");
 const m=await meta(t.id);if(m&&Number(m.size)===t.sizeBytes)return finalizeHistory(t,m);
 return inspectHistory(t,await fetch(t.location,{method:"PUT",headers:{"Content-Length":"0","Content-Range":"bytes */"+t.sizeBytes},body:new Uint8Array(0),cache:"no-store",redirect:"manual"}));
}
export async function historicalUploadChunk(token:string,studentId:string,start:number,bytes:Buffer){
 const t=open(token,studentId,"history");if(await privateRoot()!==t.root)throw new Error("La carpeta autorizada cambió.");
 if(!Number.isSafeInteger(start)||start<0||start%(256*1024)!==0||bytes.length<1||bytes.length>PILOT_CHUNK||start+bytes.length>t.sizeBytes||(start+bytes.length<t.sizeBytes&&bytes.length%(256*1024)!==0))throw new ExchangeInvalid("Bloque histórico no válido.");
 const m=await meta(t.id);if(m&&Number(m.size)===t.sizeBytes)return finalizeHistory(t,m);
 return inspectHistory(t,await fetch(t.location,{method:"PUT",headers:{"Content-Type":t.mimeType,"Content-Length":String(bytes.length),"Content-Range":"bytes "+start+"-"+(start+bytes.length-1)+"/"+t.sizeBytes},body:new Uint8Array(bytes),cache:"no-store",redirect:"manual"}));
}
async function historicalBytes(a:HistoryAsset){
 const b=Buffer.from(await(await request(API+"/files/"+encodeURIComponent(a.id)+"?alt=media")).arrayBuffer());
 if(b.length!==a.sizeBytes||createHash("sha256").update(b).digest("hex")!==a.sha256)throw new Error("Integridad del audio histórico no acreditada.");
 return b;
}
function normalizedHistoryInput(value:unknown){
 if(!value||typeof value!=="object")throw new ExchangeInvalid("Sesión inválida.");
 const x=value as Record<string,unknown>;
 if(!historySequenceOK(x.sequence)||x.recording!==true||x.storage!==true||!Array.isArray(x.assets)||![1,2,3].includes(x.assets.length))throw new ExchangeInvalid("Sesión o autorización inválidas.");
 const expected:HistorySlot[]=x.assets.length===1?["original-1"]:x.assets.length===2?["original-1","original-2"]:["original-1","original-2","playback"];
 const assets=x.assets.map((a,i)=>{if(!a||typeof a!=="object"||a.slot!==expected[i]||typeof a.id!=="string"||!idOK(a.id)||typeof a.sha256!=="string"||!hashOK(a.sha256))throw new ExchangeInvalid("Orden de originales o identificadores inválidos.");return{id:a.id as string,slot:expected[i],sha256:a.sha256 as string,name:historyAssetName(a.name)};});
 if(new Set(assets.map(a=>a.id)).size!==assets.length)throw new ExchangeInvalid("No se reutiliza el mismo objeto como partes distintas.");
 if(assets.length===2&&assets[0].sha256===assets[1].sha256)throw new ExchangeInvalid("Las dos partes originales no pueden ser copias idénticas.");
 return{sequence:x.sequence,title:boundedText(x.title,2,120),recordedAt:historyDate(x.recordedAt),authorizationReference:historyAuthorization(x.authorizationReference),assets};
}
async function checkedHistoryAssets(input:ReturnType<typeof normalizedHistoryInput>,root:string,studentId:string){
 const authorizationHash=createHash("sha256").update(input.authorizationReference).digest("hex"),assets:HistoryAssetEntry[]=[];
 for(const a of input.assets){
  const m=await meta(a.id);if(!m)throw new ExchangeInvalid("Falta original en el expediente privado.");
  const found=historyAssetReceipt(m,root,studentId);
  if(found.id!==a.id||found.sequence!==input.sequence||found.slot!==a.slot||found.sha256!==a.sha256||m.appProperties?.authorizationHash!==authorizationHash)throw new ExchangeInvalid("Original o autorización no coinciden.");
  const rows=await list(root,historyAssetFilters(studentId,found,found.sha256,authorizationHash));
  if(rows.length!==1||rows[0].id!==found.id)throw new ExchangeConflict("Original no único; revisión necesaria.");
  assets.push({...found,name:a.name});
 }
 return assets;
}
function publicHistory(data:HistoryContent,id:string,createdAt:string):HistorySession{
 return{sequence:data.sequence,title:data.title,recordedAt:data.recordedAt,recording:true,storage:true,externalProcessing:false,assets:data.assets,proof:data.proof,id,createdAt};
}
async function readHistoryManifest(m:Meta,root:string,studentId:string):Promise<{data:HistoryContent;view:HistorySession}>{
 const p=m.appProperties||{},size=Number(m.size);
 if(!idOK(m.id)||!privateChild(m,root)||p.abdfKind!==HISTORY_SESSION||p.studentId!==studentId||p.committed!=="1"||m.mimeType!=="application/json"||!hashOK(p.sha256||"")||!Number.isSafeInteger(size)||size<1||size>16384||!m.createdTime)throw new Error("Manifiesto histórico inválido.");
 const bytes=Buffer.from(await(await request(API+"/files/"+encodeURIComponent(m.id)+"?alt=media")).arrayBuffer());
 if(bytes.length!==size||createHash("sha256").update(bytes).digest("hex")!==p.sha256||(m.sha256Checksum!==undefined&&m.sha256Checksum!==p.sha256))throw new Error("Integridad del manifiesto no acreditada.");
 const data=JSON.parse(bytes.toString("utf8")) as HistoryContent;
 const input=normalizedHistoryInput(data);
 if(String(input.sequence)!==p.sequence||data.externalProcessing!==false||data.proof?.method!==(data.assets.length===3?"exact-coded-mp3-frames":"original-preserved"))throw new Error("Manifiesto incompatible.");
 const assets=await checkedHistoryAssets(input,root,studentId);
 if(JSON.stringify(assets)!==JSON.stringify(data.assets))throw new Error("Los originales del manifiesto cambiaron.");
 if(assets.length===3&&(!hashOK(data.proof.payloadSha256||"")||!Number.isSafeInteger(data.proof.frameCount)||Number(data.proof.frameCount)<1))throw new Error("Prueba de derivación inválida.");
 return{data,view:publicHistory(data,m.id,m.createdTime)};
}
export async function listHistory(studentId:string){
 if(!uuidOK(studentId))throw new ExchangeInvalid("Asignación inválida.");
 const root=await privateRoot(),rows=await list(root,historyManifestFilters(studentId)),result:HistorySession[]=[];
 for(const m of rows)result.push((await readHistoryManifest(m,root,studentId)).view);
 if(new Set(result.map(x=>x.sequence)).size!==result.length)throw new ExchangeConflict("Sesiones duplicadas; requiere revisión.");
 return result.sort((a,b)=>a.sequence-b.sequence);
}
export async function publishHistory(studentId:string,value:unknown){
 if(!uuidOK(studentId))throw new ExchangeInvalid("Asignación inválida.");
 const input=normalizedHistoryInput(value),root=await privateRoot();
 const existing=await list(root,historyManifestFilters(studentId,input.sequence));
 if(existing.length>1)throw new ExchangeConflict("Sesión histórica duplicada.");
 const assets=await checkedHistoryAssets(input,root,studentId);
 if(existing.length){
  const old=await readHistoryManifest(existing[0],root,studentId),oldInput=normalizedHistoryInput(old.data);
  if(JSON.stringify(input)!==JSON.stringify(oldInput))throw new ExchangeConflict("La sesión histórica original no se puede modificar.");
  return old.view;
 }
 let proof:HistoryProof={method:"original-preserved"};
 if(assets.length===3){
  if(assets.some(a=>a.mimeType!=="audio/mpeg"))throw new ExchangeInvalid("Para acreditar un derivado combinado se requieren dos originales MP3 y el derivado MP3 sin recodificar.");
  const combined=createHash("sha256");
  const first=mp3Payload(await historicalBytes(assets[0]),combined),second=mp3Payload(await historicalBytes(assets[1]),combined),derived=mp3Payload(await historicalBytes(assets[2]));
  const expected=combined.digest("hex");
  if(first.frames+second.frames!==derived.frames||expected!==derived.payloadSha256||derived.xingFrames!==derived.frames)throw new ExchangeInvalid("El derivado no conserva todos los frames en el orden acreditado, o su índice no es correcto.");
  proof={method:"exact-coded-mp3-frames",frameCount:derived.frames,payloadSha256:derived.payloadSha256};
 }
 const data:HistoryContent={sequence:input.sequence,title:input.title,recordedAt:input.recordedAt,authorizationReference:input.authorizationReference,recording:true,storage:true,externalProcessing:false,assets,proof};
 const content=JSON.stringify(data),digest=createHash("sha256").update(content).digest("hex"),id=await newDriveId(),boundary="abdf"+randomBytes(18).toString("hex");
 const metadata={id,name:"abdf-history-session-"+input.sequence+".json",mimeType:"application/json",parents:[root],appProperties:{abdfKind:HISTORY_SESSION,studentId,sequence:String(input.sequence),sha256:digest,committed:"1"}};
 const body="--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+JSON.stringify(metadata)+"\r\n--"+boundary+"\r\nContent-Type: application/json\r\n\r\n"+content+"\r\n--"+boundary+"--\r\n";
 const m=await(await request(UPLOAD+"/files?uploadType=multipart&fields="+encodeURIComponent(FIELDS),{method:"POST",headers:{"Content-Type":"multipart/related; boundary="+boundary},body})).json() as Meta;
 const confirmed=await list(root,historyManifestFilters(studentId,input.sequence));
 if(m.id!==id||confirmed.length!==1||confirmed[0].id!==id||confirmed[0].appProperties?.sha256!==digest)throw new ExchangeConflict("No se confirmó una sesión única.");
 const restored=await readHistoryManifest(confirmed[0],root,studentId);
 if(JSON.stringify(restored.data)!==content)throw new ExchangeConflict("El manifiesto leído no corresponde a la sesión autorizada.");
 return restored.view;
}
export async function historicalAudio(id:string,studentId:string,range:string|null){
 if(!uuidOK(studentId)||!idOK(id))return new Response(null,{status:404});
 const root=await privateRoot(),m=await meta(id);
 if(!m||m.id!==id||!privateChild(m,root)||m.appProperties?.abdfKind!==HISTORY_MEDIA||m.appProperties.studentId!==studentId||m.appProperties.committed!=="1")return new Response(null,{status:404});
 const a=historyAssetReceipt(m,root,studentId),rows=await list(root,historyManifestFilters(studentId,a.sequence));
 if(rows.length!==1)return new Response(null,{status:404});
 const manifest=(await readHistoryManifest(rows[0],root,studentId)).view;
 if(manifest.sequence!==a.sequence||!manifest.assets.some(x=>x.id===id&&x.sha256===a.sha256&&x.slot===a.slot&&x.mimeType===a.mimeType&&x.sizeBytes===a.sizeBytes&&x.durationMs===a.durationMs))return new Response(null,{status:404});
 const headers:Record<string,string>={};if(range){if(!/^bytes=(?:\d+-\d*|-\d+)$/.test(range))return new Response(null,{status:416});headers.Range=range;}
 const r=await request(API+"/files/"+encodeURIComponent(a.id)+"?alt=media",{headers},[416]);
 const out=new Headers({"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Type":a.mimeType,"Content-Disposition":"inline","Accept-Ranges":"bytes"});
 for(const k of ["content-range","content-length"])if(r.headers.has(k))out.set(k,r.headers.get(k)!);
 return new Response(r.body,{status:r.status,headers:out});
}


// D01/D02: append-only agreed learning goals. Independent of the legacy exchange store.
const GOALS_KIND="abdf-goals-v1";
export type GoalProvenance={dimension:keyof typeof GOAL_DIMENSIONS;sourceKind:keyof typeof GOAL_PROVENANCE;reference:string;date:string|null;priority:keyof typeof GOAL_PRIORITY};
export type GoalCriterion={original:string;task:string;behavior:string;context:string;evidence:string;comparison:string;criterion:string;provenance?:GoalProvenance};
export type GoalContent={targetLanguage:string;supportLanguage:string;objectives:GoalCriterion[]};
export type GoalInput=
 |{kind:"proposal";requestId:string;baseId:string|null;derivedFrom:string|null;content:GoalContent;workflow?:"reviewed-v1"}
 |{kind:"review";requestId:string;proposalId:string;note:string}
 |{kind:"rejection";requestId:string;proposalId:string;reason:string}
 |{kind:"agreement";requestId:string;proposalId:string}
 |{kind:"publication";requestId:string;proposalId:string;baseId:string|null;agreementId:string|null;agreementReference:string};
type GoalActor="owner"|"student";
export type GoalEvent=GoalInput&{actor:GoalActor;id:string;createdAt:string};
type GoalProposal=Extract<GoalEvent,{kind:"proposal"}>;
type GoalAgreement=Extract<GoalEvent,{kind:"agreement"}>;
type GoalPublication=Extract<GoalEvent,{kind:"publication"}>;
export type GoalVersion={version:number;publication:GoalPublication;proposal:GoalProposal;agreement:GoalAgreement|null};
export type GoalState={current:GoalVersion|null;versions:GoalVersion[];proposals:GoalProposal[];agreements:GoalAgreement[];reviews?:Extract<GoalEvent,{kind:"review"}>[];rejections?:Extract<GoalEvent,{kind:"rejection"}>[]};
const goalRef=(v:unknown,optional=false):string|null=>{
 if(optional&&(v===null||v===undefined||v===""))return null;
 if(typeof v!=="string"||!idOK(v))throw new ExchangeInvalid("Referencia de objetivo inválida.");
 return v;
};
function goalContent(value:unknown):GoalContent{
 if(!value||typeof value!=="object"||Array.isArray(value))throw new ExchangeInvalid("Objetivos inválidos.");
 const v=value as Record<string,unknown>;
 if(!Array.isArray(v.objectives)||v.objectives.length<1||v.objectives.length>6)throw new ExchangeInvalid("Incluye de uno a seis objetivos.");
 return{targetLanguage:boundedText(v.targetLanguage,1,60),supportLanguage:boundedText(v.supportLanguage,0,60),objectives:v.objectives.map(o=>{
  if(!o||typeof o!=="object"||Array.isArray(o))throw new ExchangeInvalid("Objetivo inválido.");
  const legacy={original:boundedText(o.original,1,800),task:boundedText(o.task??"",0,400),behavior:boundedText(o.behavior??"",0,400),context:boundedText(o.context??"",0,400),evidence:boundedText(o.evidence??"",0,400),comparison:boundedText(o.comparison??"",0,400),criterion:boundedText(o.criterion??"",0,400)};
  if(o.provenance===undefined)return legacy;
  const p=o.provenance;
  if(!p||typeof p!=="object"||!Object.prototype.hasOwnProperty.call(GOAL_DIMENSIONS,p.dimension)||!Object.prototype.hasOwnProperty.call(GOAL_PROVENANCE,p.sourceKind)||!Object.prototype.hasOwnProperty.call(GOAL_PRIORITY,p.priority)||p.date!==null&&(typeof p.date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(p.date)||!Number.isFinite(Date.parse(p.date))||new Date(p.date).toISOString().slice(0,10)!==p.date))throw new ExchangeInvalid("Procedencia o fecha del criterio inválida.");
  return{...legacy,provenance:{dimension:p.dimension,sourceKind:p.sourceKind,reference:boundedText(p.reference,3,400),date:p.date,priority:p.priority}};
 })};
}
export function goalComplete(content:GoalContent){return content.objectives.every(o=>[o.original,o.task,o.behavior,o.context,o.evidence,o.comparison,o.criterion].every(x=>x.trim().length>0));}
function goalInput(value:unknown):GoalInput{
 if(!value||typeof value!=="object"||Array.isArray(value))throw new ExchangeInvalid("Solicitud de objetivos inválida.");
 const p=value as Record<string,unknown>,requestId=typeof p.requestId==="string"?p.requestId.toLowerCase():"";
 if(!uuidOK(requestId))throw new ExchangeInvalid("Solicitud de objetivos sin identificador.");
 if(p.kind==="proposal"){
  const proposal={kind:"proposal" as const,requestId,baseId:goalRef(p.baseId,true),derivedFrom:goalRef(p.derivedFrom,true),content:goalContent(p.content)};
  if(p.workflow===undefined){if(proposal.content.objectives.some(o=>o.provenance))throw new ExchangeInvalid("La procedencia requiere revisión explícita.");return proposal;}
  if(p.workflow!=="reviewed-v1"||!proposal.content.objectives.every(o=>o.provenance))throw new ExchangeInvalid("Documenta la procedencia de cada objetivo nuevo.");
  return{...proposal,workflow:"reviewed-v1"};
 }
 if(p.kind==="review")return{kind:"review",requestId,proposalId:goalRef(p.proposalId)!,note:boundedText(p.note,3,800)};
 if(p.kind==="rejection")return{kind:"rejection",requestId,proposalId:goalRef(p.proposalId)!,reason:boundedText(p.reason,3,800)};
 if(p.kind==="agreement")return{kind:"agreement",requestId,proposalId:goalRef(p.proposalId)!};
 if(p.kind==="publication"){
  const agreementId=goalRef(p.agreementId,true),agreementReference=boundedText(p.agreementReference??"",0,500);
  if((!!agreementId===!!agreementReference)||(!agreementId&&agreementReference.length<3))throw new ExchangeInvalid("Acredita un acuerdo del alumno o una referencia verificable a un acuerdo existente.");
  return{kind:"publication",requestId,proposalId:goalRef(p.proposalId)!,baseId:goalRef(p.baseId,true),agreementId,agreementReference};
 }
 throw new ExchangeInvalid("Operación de objetivos inválida.");
}
function goalRoleAllowed(actor:GoalActor,kind:GoalInput["kind"]){return kind==="proposal"||kind==="rejection"||(kind==="agreement"?actor==="student":actor==="owner");}
const goalFilters=(studentId:string)=>[prop("abdfKind",GOALS_KIND),prop("studentId",studentId)];
async function readGoal(m:Meta,root:string,studentId:string):Promise<GoalRecord>{
 const p=m.appProperties||{},n=Number(m.size);
 if(!privateChild(m,root)||p.abdfKind!==GOALS_KIND||p.studentId!==studentId||m.mimeType!=="application/json"||!uuidOK(p.requestId||"")||!hashOK(p.sha256||"")||!Number.isSafeInteger(n)||n<1||n>32768||!m.createdTime||!Number.isFinite(Date.parse(m.createdTime)))throw new Error("Registro de objetivo inválido.");
 const bytes=Buffer.from(await(await request(API+"/files/"+encodeURIComponent(m.id)+"?alt=media")).arrayBuffer());
 if(bytes.length!==n||createHash("sha256").update(bytes).digest("hex")!==p.sha256||(m.sha256Checksum!==undefined&&m.sha256Checksum!==p.sha256))throw new Error("Integridad del objetivo no acreditada.");
 const raw=JSON.parse(bytes.toString("utf8")),data=goalInput(raw),actor=raw.actor as GoalActor,atomic=pedagogyAtomic(raw,m,root);
 if((actor!=="owner"&&actor!=="student")||!goalRoleAllowed(actor,data.kind)||actor!==p.actor||data.kind!==p.goalKind||data.requestId!==p.requestId||JSON.stringify(atomic?{...data,actor,atomic}:{...data,actor})!==bytes.toString("utf8"))throw new Error("Procedencia del objetivo no acreditada.");
 return{stream:"goal",event:{...data,actor,id:m.id,createdAt:m.createdTime},recordSha256:p.sha256,atomic};
}
function goalState(events:GoalEvent[]):GoalState{
 if(new Set(events.map(e=>e.id)).size!==events.length||new Set(events.map(e=>e.requestId)).size!==events.length)throw new ExchangeConflict("Objetivos duplicados; requiere revisión.");
 const proposals=events.filter((x):x is GoalProposal=>x.kind==="proposal"),agreements=events.filter((x):x is GoalAgreement=>x.kind==="agreement"),publications=events.filter((x):x is GoalPublication=>x.kind==="publication");
 const ps=new Map(proposals.map(p=>[p.id,p])),as=new Map(agreements.map(a=>[a.id,a])),pubs=new Map(publications.map(p=>[p.id,p]));
 const reviews=events.filter((x):x is Extract<GoalEvent,{kind:"review"}>=>x.kind==="review"),rejections=events.filter((x):x is Extract<GoalEvent,{kind:"rejection"}>=>x.kind==="rejection");
 for(const records of [reviews,rejections]){
  if(new Set(records.map(r=>r.proposalId)).size!==records.length)throw new ExchangeConflict("Decisiones de propuesta duplicadas; requieren reconciliación.");
  for(const r of records){const p=ps.get(r.proposalId);if(!p||p.createdAt>r.createdAt)throw new ExchangeConflict("Decisión sin propuesta acreditada.");}
 }
 for(const r of reviews)if(r.actor!=="owner"||!goalComplete(ps.get(r.proposalId)!.content))throw new ExchangeConflict("Revisión docente incompleta.");
 const reviewed=(proposalId:string,at:string)=>reviews.some(r=>r.proposalId===proposalId&&r.createdAt<=at);
 const rejected=(proposalId:string)=>rejections.some(r=>r.proposalId===proposalId);
 for(const p of proposals){
  if(p.baseId!==null&&(!pubs.has(p.baseId)||pubs.get(p.baseId)!.createdAt>p.createdAt))throw new Error("Versión de referencia inexistente o posterior.");
    const ancestry=new Set([p.id]);let node=p;
  while(node.derivedFrom){const parent=ps.get(node.derivedFrom);if(!parent||parent.baseId!==p.baseId||ancestry.has(parent.id)||parent.createdAt>node.createdAt)throw new Error("Procedencia de propuesta inválida.");ancestry.add(parent.id);node=parent;}
 }
  if(new Set(agreements.map(a=>a.proposalId)).size!==agreements.length)throw new ExchangeConflict("Acuerdos duplicados para una propuesta; requiere revisión.");
 for(const a of agreements)if(!ps.has(a.proposalId)||a.actor!=="student"||ps.get(a.proposalId)!.createdAt>a.createdAt||ps.get(a.proposalId)!.workflow==="reviewed-v1"&&!reviewed(a.proposalId,a.createdAt))throw new Error("Acuerdo sin propuesta revisada del expediente.");
 const versions:GoalVersion[]=[];let head:string|null=null;
 for(;;){
  const next=publications.filter(p=>p.baseId===head);
  if(next.length>1)throw new ExchangeConflict("Hay dos publicaciones para la misma versión; revisión necesaria.");
  if(next.length===0)break;
  const p=next[0],proposal=ps.get(p.proposalId),agreement=p.agreementId?as.get(p.agreementId):null;
  if(!proposal||proposal.baseId!==p.baseId||proposal.createdAt>p.createdAt||!goalComplete(proposal.content)||rejected(p.proposalId)||proposal.workflow==="reviewed-v1"&&!reviewed(p.proposalId,p.createdAt)||p.actor!=="owner"||(p.agreementId&&(!agreement||agreement.proposalId!==proposal.id||agreement.createdAt>p.createdAt))||(!p.agreementId&&!p.agreementReference)||versions.some(v=>v.publication.id===p.id))throw new Error("Publicación de objetivos incoherente.");
  versions.push({version:versions.length+1,publication:p,proposal,agreement:agreement??null});head=p.id;
 }
 if(versions.length!==publications.length)throw new Error("Historial de objetivos no lineal.");
 const order=(a:GoalEvent,b:GoalEvent)=>b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id);
 return{current:versions.at(-1)??null,versions,proposals:[...proposals].sort(order),agreements:[...agreements].sort(order),reviews:[...reviews].sort(order),rejections:[...rejections].sort(order)};
}
// One immutable per-student ledger for goals and shared exchanges. Legacy records are
// a content-addressed prefix; the deployment administrator pins the first unused slot.
// No process-local mutex, no non-atomic fallback, no private slot metadata in projections.
type PedagogyAtomic={version:2;previousHead:string;nextSlot:string};
type GoalRecord={stream:"goal";event:GoalEvent;recordSha256:string;atomic?:PedagogyAtomic};
type ExchangeRecord={stream:"exchange";event:Exchange;recordSha256:string;atomic?:PedagogyAtomic};
type PedagogyRecord=GoalRecord|ExchangeRecord;
type PedagogyAnchor={version:2;scopeSha256:string;legacyDigest:string;firstSlot:string};
type PedagogyLedger={records:PedagogyRecord[];events:GoalEvent[];goals:GoalState;items:Exchange[];head:string;legacyDigest:string;nextSlot:string|null;writeMode:"atomic-v2"|"anchor-required"};
const pedagogyHash=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const pedagogyScope=(root:string,studentId:string)=>pedagogyHash(["abdf-pedagogy-atomic-v2",root,studentId]);
const pedagogyPrefix=(records:PedagogyRecord[])=>pedagogyHash(records.map(r=>[r.stream,r.event.id,r.recordSha256]).sort((a,b)=>a[1].localeCompare(b[1])));
const pedagogyNextHead=(head:string,r:PedagogyRecord)=>pedagogyHash([head,r.stream,r.event.id,r.recordSha256]);
function pedagogyAtomic(raw:Record<string,unknown>,m:Meta,root:string):PedagogyAtomic|undefined{
 const p=m.appProperties||{};
 if(p.slotVersion===undefined&&raw.atomic===undefined)return undefined;
 const a=raw.atomic as PedagogyAtomic|undefined;
 if(p.slotVersion!=="2"||!a||a.version!==2||typeof a.previousHead!=="string"||!hashOK(a.previousHead)||typeof a.nextSlot!=="string"||!idOK(a.nextSlot)||a.nextSlot===root||a.nextSlot===m.id)throw new ExchangeConflict("Sucesor pedagógico inválido.");
 return{version:2,previousHead:a.previousHead,nextSlot:a.nextSlot};
}
function pedagogyAnchor(root:string,studentId:string){
 const raw=process.env.ABDF_PEDAGOGY_ATOMIC_ANCHORS_JSON;
 if(!raw)return null;
 let anchors:PedagogyAnchor[];
 try{anchors=JSON.parse(raw);}catch{throw new ExchangeConflict("Anclas pedagógicas inválidas.");}
 if(!Array.isArray(anchors)||anchors.length>100||anchors.some(a=>!a||a.version!==2||typeof a.scopeSha256!=="string"||!hashOK(a.scopeSha256)||typeof a.legacyDigest!=="string"||!hashOK(a.legacyDigest)||typeof a.firstSlot!=="string"||!idOK(a.firstSlot)||a.firstSlot===root)||new Set(anchors.map(a=>a.scopeSha256)).size!==anchors.length||new Set(anchors.map(a=>a.firstSlot)).size!==anchors.length)throw new ExchangeConflict("Anclas pedagógicas inválidas o duplicadas.");
 return anchors.find(a=>a.scopeSha256===pedagogyScope(root,studentId))??null;
}
async function readPedagogy(m:Meta,root:string,studentId:string):Promise<PedagogyRecord>{
 return m.appProperties?.abdfKind===GOALS_KIND?readGoal(m,root,studentId):readExchange(m,root,studentId);
}
async function pedagogyLedger(root:string,studentId:string):Promise<PedagogyLedger>{
 const [g,x]=await Promise.all([list(root,goalFilters(studentId)),exchangeRows(root,studentId)]);
 const rows=[...g,...x];
 if(g.length>200||x.length>200||new Set(rows.map(m=>m.id)).size!==rows.length)throw new ExchangeConflict("Historial pedagógico ambiguo o fuera del límite; no se devuelve un estado parcial.");
 // Parallel bounded point reads of indexed records; traverse the pinned chain by ID,
 // including the not-yet-indexed tail. Do not trust stale list metadata for privacy or content.
 const indexed=new Map<string,PedagogyRecord>();
 for(let i=0;i<rows.length;i+=8){
  const batch=await Promise.all(rows.slice(i,i+8).map(async old=>{
   const fresh=await meta(old.id);
   if(!fresh||fresh.id!==old.id)throw new ExchangeConflict("Registro pedagógico indexado no recuperado.");
   return readPedagogy(fresh,root,studentId);
  }));
  for(const r of batch)indexed.set(r.event.id,r);
 }
 const records=[...indexed.values()].filter(r=>!r.atomic);
 const legacyCount=records.length;
 const legacyDigest=pedagogyPrefix(records),anchor=pedagogyAnchor(root,studentId);
 let head=legacyDigest,nextSlot:string|null=null;
 const seen=new Set(records.map(r=>r.event.id)),requests=new Set(records.map(r=>r.stream+":"+r.event.requestId));
 if(!anchor){
  if(rows.length!==legacyCount)throw new ExchangeConflict("Falta el ancla del historial pedagógico atómico; no se devuelve un prefijo parcial.");
 }else{
  if(anchor.legacyDigest!==legacyDigest)throw new ExchangeConflict("El prefijo histórico pedagógico cambió; requiere reconciliación.");
  let slot=anchor.firstSlot;
  for(;;){
   if(slot===root||seen.has(slot))throw new ExchangeConflict("Ciclo o colisión de posiciones pedagógicas.");
   let r=indexed.get(slot);
   if(!r){const m=await meta(slot);if(!m)break;if(m.id!==slot)throw new ExchangeConflict("Identidad pedagógica no acreditada.");r=await readPedagogy(m,root,studentId);}
   if(records.length>=400)throw new ExchangeConflict("Límite pedagógico no acreditado.");
   const key=r.stream+":"+r.event.requestId;
   if(!r.atomic||r.atomic.previousHead!==head||requests.has(key))throw new ExchangeConflict("Cadena pedagógica incoherente; no se admite otra versión.");
   records.push(r);seen.add(r.event.id);requests.add(key);head=pedagogyNextHead(head,r);slot=r.atomic.nextSlot;
  }
  if(rows.some(m=>!seen.has(m.id)))throw new ExchangeConflict("Registros pedagógicos fuera de la cadena acreditada; no se ocultan.");
  nextSlot=slot;
 }
 const events=records.filter((r):r is GoalRecord=>r.stream==="goal").map(r=>r.event),items=records.filter((r):r is ExchangeRecord=>r.stream==="exchange").map(r=>r.event);
 if(events.length>200||items.length>200)throw new ExchangeConflict("Historial pedagógico completo; requiere partición explícita.");
 return{records,events,goals:goalState(events),items:projectExchanges(items),head,legacyDigest,nextSlot,writeMode:nextSlot?"atomic-v2":"anchor-required"};
}
// Assignment-scoped view: no anchors, hashes, slots or internal records.
export async function pedagogyView(studentId:string){
 if(!uuidOK(studentId))throw new ExchangeInvalid("Asignación inválida.");
 const l=await pedagogyLedger(await privateRoot(),studentId);
 return{goals:l.goals,items:l.items,writeMode:l.writeMode};
}
export async function inspectPedagogy(studentId:string){
 if(!uuidOK(studentId))throw new ExchangeInvalid("Asignación inválida.");
 const l=await pedagogyLedger(await privateRoot(),studentId);
 return{head:l.head,legacyDigest:l.legacyDigest,goalCount:l.events.length,exchangeCount:l.items.length,writeMode:l.writeMode};
}
export async function reservePedagogyAnchor(studentId:string,expectedDigest:string):Promise<PedagogyAnchor>{
 if(!uuidOK(studentId)||!hashOK(expectedDigest))throw new ExchangeInvalid("Solicitud de ancla inválida.");
 const root=await privateRoot(),before=await pedagogyLedger(root,studentId);
 if(before.nextSlot||before.legacyDigest!==expectedDigest)throw new ExchangeConflict("Ancla existente o prefijo modificado; no se reemplaza.");
 const firstSlot=await newDriveId();
 if(firstSlot===root||await meta(firstSlot)||before.records.some(r=>r.event.id===firstSlot))throw new ExchangeConflict("Posición inicial no disponible.");
 const after=await pedagogyLedger(root,studentId);
 if(after.nextSlot||after.head!==before.head)throw new ExchangeConflict("El prefijo cambió durante la reserva.");
 return{version:2,scopeSha256:pedagogyScope(root,studentId),legacyDigest:before.legacyDigest,firstSlot};
}
async function commitPedagogy(root:string,studentId:string,ledger:PedagogyLedger,stream:"goal"|"exchange",data:(GoalInput&{actor:GoalActor})|ExchangeInput){
 const slot=ledger.nextSlot;
 if(!slot)throw new ExchangeConflict("Escritura pedagógica en pausa: falta ancla de almacenamiento atómico.");
 if(ledger.records.length>=400||(stream==="goal"?ledger.events.length:ledger.items.length)>=200)throw new ExchangeConflict("Historial pedagógico completo; requiere partición explícita.");
 const following=await newDriveId();
 if(following===slot||following===root||ledger.records.some(r=>r.event.id===following)||await meta(following))throw new ExchangeConflict("Posición sucesora no disponible.");
 const atomic:PedagogyAtomic={version:2,previousHead:ledger.head,nextSlot:following},content=JSON.stringify({...data,atomic}),digest=createHash("sha256").update(content).digest("hex");
 if(Buffer.byteLength(content)>(stream==="goal"?32768:16384))throw new ExchangeInvalid("Registro pedagógico demasiado extenso.");
 const props:Props=stream==="goal"?{abdfKind:GOALS_KIND,studentId,requestId:data.requestId,actor:(data as GoalInput&{actor:GoalActor}).actor,goalKind:data.kind,sha256:digest,slotVersion:"2"}:{abdfKind:exchangeStorageKind((data as ExchangeInput).kind),studentId,requestId:data.requestId,exchangeKind:data.kind,sha256:digest,slotVersion:"2"};
 const boundary="abdf"+randomBytes(18).toString("hex"),metadata={id:slot,name:"abdf-"+stream+"-"+data.requestId+".json",mimeType:"application/json",parents:[root],appProperties:props};
 const body="--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+JSON.stringify(metadata)+"\r\n--"+boundary+"\r\nContent-Type: application/json\r\n\r\n"+content+"\r\n--"+boundary+"--\r\n";
 let failure:unknown;
 try{
  const r=await request(UPLOAD+"/files?uploadType=multipart&fields="+encodeURIComponent(FIELDS),{method:"POST",headers:{"Content-Type":"multipart/related; boundary="+boundary},body},[409]);
  if(r.status!==409){const m=await r.json() as Meta;if(m.id!==slot||m.appProperties?.sha256!==digest)throw new Error("Registro pedagógico no confirmado.");}
 }catch(e){failure=e;}
 // A timeout can follow successful creation. Read precisely the attempted slot.
 const m=await meta(slot);if(!m)throw failure||new Error("La posición pedagógica aún no se confirma; reintenta la misma solicitud.");
 const record=await readPedagogy(m,root,studentId);
 const actual=record.stream==="goal"?{...goalInput(record.event),actor:record.event.actor}:exchangeInput(record.event);
 if(record.stream!==stream||record.atomic?.previousHead!==ledger.head||JSON.stringify(actual)!==JSON.stringify(data))throw new ExchangeConflict("Otro registro ocupó la versión esperada. Conserva tu texto y actualiza.");
 const fresh=await pedagogyLedger(root,studentId);
 if(!fresh.records.some(r=>r.event.id===slot&&r.recordSha256===record.recordSha256))throw new Error("Registro pedagógico no recuperado.");
 return{record,fresh};
}
export async function listGoals(studentId:string){
 if(!uuidOK(studentId))throw new ExchangeInvalid("Asignación inválida.");
 return (await pedagogyLedger(await privateRoot(),studentId)).goals;
}
export async function appendGoal(studentId:string,actor:GoalActor,value:unknown){
 if(!uuidOK(studentId))throw new ExchangeInvalid("Asignación inválida.");
 const input=goalInput(value);
 if(!goalRoleAllowed(actor,input.kind))throw new ExchangeInvalid("El rol no puede realizar esta operación.");
 const root=await privateRoot(),ledger=await pedagogyLedger(root,studentId),events=ledger.events,state=ledger.goals;
 const data={...input,actor},content=JSON.stringify(data);
 if(Buffer.byteLength(content)>32768)throw new ExchangeInvalid("Objetivos demasiado extensos.");
 const replay=events.find(e=>e.requestId===input.requestId);
 if(replay){
  if(JSON.stringify({...goalInput(replay),actor:replay.actor})!==content)throw new ExchangeConflict("La solicitud ya existe con otro contenido.");
  return{event:replay,state};
 }
 if(!ledger.nextSlot)throw new ExchangeConflict("Escritura pedagógica en pausa: falta ancla de almacenamiento atómico.");
 const baseId=state.current?.publication.id??null;
 if(input.kind==="proposal"){
  if(input.baseId!==baseId)throw new ExchangeConflict("La versión vigente cambió; actualiza antes de proponer.");
  if(input.derivedFrom&&!state.proposals.some(p=>p.id===input.derivedFrom&&p.baseId===baseId))throw new ExchangeInvalid("Propuesta de procedencia no vigente.");
 }else{
  const p=state.proposals.find(x=>x.id===input.proposalId);
  if(!p||p.baseId!==baseId)throw new ExchangeConflict("La propuesta no corresponde a la versión vigente.");
  if(state.rejections?.some(r=>r.proposalId===p.id))throw new ExchangeConflict("La propuesta fue rechazada. Conserva su historial y prepara una nueva.");
  if(input.kind==="rejection"){
   if(state.versions.some(v=>v.proposal.id===p.id))throw new ExchangeConflict("No se rechaza una versión publicada; propón una nueva versión.");
  }else{
   if(!goalComplete(p.content))throw new ExchangeInvalid("Completa tarea, conducta, contexto, evidencia, comparación y criterio antes del acuerdo.");
   if(input.kind==="review"){
    if(state.reviews?.some(r=>r.proposalId===p.id))throw new ExchangeConflict("La propuesta ya fue revisada.");
   }else{
    if(p.workflow==="reviewed-v1"&&!state.reviews?.some(r=>r.proposalId===p.id))throw new ExchangeInvalid("Requiere revisión docente antes de deliberar o acordar.");
  if(input.kind==="agreement"){
   if(state.agreements.some(a=>a.proposalId===p.id))throw new ExchangeConflict("La propuesta ya tiene acuerdo del alumno.");
  }else{
   if(input.baseId!==baseId)throw new ExchangeConflict("La versión vigente cambió; actualiza.");
   if(input.agreementId&&!state.agreements.some(a=>a.id===input.agreementId&&a.proposalId===p.id))throw new ExchangeInvalid("El acuerdo no corresponde exactamente a esta propuesta.");
  }
   }
  }
 }
 const committed=await commitPedagogy(root,studentId,ledger,"goal",data);
 if(committed.record.stream!=="goal")throw new ExchangeConflict("El registro recuperado no es un objetivo.");
 return{event:committed.record.event,state:committed.fresh.goals};
}


// D02: immutable legacy prefix plus one provider-reserved slot per successor.
// Drive creates at a pre-generated ID once; a competing creation returns 409.
// The initial anchor is provisioned exactly once by the deployment administrator.
// Never infer a bootstrap slot from a list query or fall back to non-atomic writes.
const D02_KIND="abdf-d02-review-v1",D02_MAX=1024*1024,D02_LIMIT=200;
type D02Request=ReturnType<typeof normalizeD02>;
type D02Record={id:string;createdAt:string;actor:"owner";request:D02Request;payload:ReturnType<typeof prepareD02>;recordSha256:string;atomic?:{version:2;nextSlot:string}};
type D02Anchor={version:2;scopeSha256:string;legacyHead:string;legacyDigest:string;firstSlot:string};
const d02Scope=(root:string,studentId:string)=>createHash("sha256").update(JSON.stringify(["abdf-d02-atomic-v2",root,studentId])).digest("hex");
const d02Filters=(studentId:string)=>[prop("abdfKind",D02_KIND),prop("studentId",studentId)];
const d02Head=(events:D02Record[])=>createHash("sha256").update(JSON.stringify(events.map(e=>e.id).sort())).digest("hex");
const d02PrefixDigest=(events:D02Record[])=>createHash("sha256").update(JSON.stringify(events.map(e=>[e.id,e.recordSha256]).sort((a,b)=>a[0].localeCompare(b[0])))).digest("hex");
function d02Anchor(root:string,studentId:string):D02Anchor|null{
 const raw=process.env.ABDF_D02_ATOMIC_ANCHOR_JSON;
 if(!raw)return null;
 const a=JSON.parse(raw) as D02Anchor;
 if(!a||a.version!==2||typeof a.scopeSha256!=="string"||!hashOK(a.scopeSha256)||typeof a.legacyHead!=="string"||!hashOK(a.legacyHead)||typeof a.legacyDigest!=="string"||!hashOK(a.legacyDigest)||typeof a.firstSlot!=="string"||!idOK(a.firstSlot)||a.firstSlot===root)throw new D02Conflict("Ancla D02 inválida; no se permite escribir.");
 return a.scopeSha256===d02Scope(root,studentId)?a:null;
}
async function readD02Record(m:Meta,root:string,studentId:string):Promise<D02Record>{
 const p=m.appProperties||{},n=Number(m.size);
 if(!privateChild(m,root)||p.abdfKind!==D02_KIND||p.studentId!==studentId||p.actor!=="owner"||m.mimeType!=="application/json"||!uuidOK(p.requestId||"")||!hashOK(p.sha256||"")||!Number.isSafeInteger(n)||n<1||n>D02_MAX||!m.createdTime||!Number.isFinite(Date.parse(m.createdTime)))throw new Error("Registro privado D02 inválido.");
 const bytes=Buffer.from(await(await request(API+"/files/"+encodeURIComponent(m.id)+"?alt=media")).arrayBuffer());
 if(bytes.length!==n||createHash("sha256").update(bytes).digest("hex")!==p.sha256||(m.sha256Checksum!==undefined&&m.sha256Checksum!==p.sha256))throw new Error("Integridad D02 no acreditada.");
 const raw=JSON.parse(bytes.toString("utf8")),req=normalizeD02(raw.request);
 const record={actor:"owner" as const,request:req,payload:raw.payload};
 let atomic:D02Record["atomic"];
 if(p.slotVersion==="2"){
  if(!raw.atomic||raw.atomic.version!==2||typeof raw.atomic.nextSlot!=="string"||!idOK(raw.atomic.nextSlot)||raw.atomic.nextSlot===m.id||raw.atomic.nextSlot===root)throw new D02Conflict("Sucesor reservado D02 inválido.");
  atomic={version:2,nextSlot:raw.atomic.nextSlot};
 }else if(p.slotVersion!==undefined||raw.atomic!==undefined)throw new D02Conflict("Versión de almacenamiento D02 no reconocida.");
 const canonical=atomic?{...record,atomic}:record;
 if(raw.actor!=="owner"||req.requestId!==p.requestId||req.kind!==p.recordKind||JSON.stringify(canonical)!==bytes.toString("utf8"))throw new Error("Procedencia D02 incoherente.");
 if(req.kind==="run")replayD02(raw.payload);
 return{id:m.id,createdAt:m.createdTime,...record,recordSha256:p.sha256,...(atomic?{atomic}:{})};
}
async function d02Records(root:string,studentId:string){
 const rows=await list(root,d02Filters(studentId));
 if(rows.length>D02_LIMIT||new Set(rows.map(m=>m.id)).size!==rows.length)throw new D02Conflict("Historial D02 ambiguo o fuera del límite del piloto; no se entrega un estado parcial.");
 // Point-read fresh metadata and content in bounded batches, then traverse the
 // reserved successor chain. The list index is not proof of privacy or recency.
 const indexed=new Map<string,D02Record>();
 for(let i=0;i<rows.length;i+=8){
  const batch=await Promise.all(rows.slice(i,i+8).map(async old=>{const fresh=await meta(old.id);if(!fresh||fresh.id!==old.id)throw new D02Conflict("Registro D02 indexado no recuperado.");return readD02Record(fresh,root,studentId);}));
  for(const record of batch)indexed.set(record.id,record);
 }
 const legacy=[...indexed.values()].filter(record=>!record.atomic);
 const legacyHead=d02Head(legacy),legacyDigest=d02PrefixDigest(legacy),anchor=d02Anchor(root,studentId);
 if(!anchor){
  if(rows.length!==legacy.length)throw new D02Conflict("Falta el ancla del historial D02 atómico; no se devuelve un estado parcial.");
  return{events:legacy,nextSlot:null,legacyHead,legacyDigest,writeMode:"anchor-required" as const};
 }
 if(anchor.legacyHead!==legacyHead||anchor.legacyDigest!==legacyDigest)throw new D02Conflict("El prefijo histórico D02 cambió después de reservar el ancla; requiere reconciliación sin borrar registros.");
 const events=[...legacy],seen=new Set(legacy.map(e=>e.id)),requests=new Set(legacy.map(e=>e.request.requestId));
 let slot=anchor.firstSlot;
 // Point reads traverse the single committed chain even if list indexing lags.
 for(;;){
  if(seen.has(slot)||slot===root)throw new D02Conflict("Ciclo o colisión de posiciones D02.");
  let rec=indexed.get(slot);
  if(!rec){const m=await meta(slot);if(!m)break;if(m.id!==slot)throw new D02Conflict("Identidad de cadena D02 no acreditada.");rec=await readD02Record(m,root,studentId);}
  if(events.length>=D02_LIMIT)throw new D02Conflict("Límite de cadena D02 no acreditado.");
  if(!rec.atomic||rec.request.expectedHead!==d02Head(events)||requests.has(rec.request.requestId))throw new D02Conflict("Cadena D02 incoherente; no se admite otro sucesor.");
  events.push(rec);seen.add(rec.id);requests.add(rec.request.requestId);slot=rec.atomic.nextSlot;
 }
 if(rows.some(m=>!seen.has(m.id)))throw new D02Conflict("Se detectaron registros D02 fuera de la cadena acreditada; no se ocultan.");
 return{events,nextSlot:slot,legacyHead,legacyDigest,writeMode:"atomic-v2" as const};
}
async function d02Snapshot(studentId:string,root:string){
 // Anchored append-only streams can be observed at a common cut: read both
 // prefixes, then verify their exact next slots are still vacant. No mutex,
 // no transaction claim, no index-only inference. Legacy readers rely on the
 // release precondition that obsolete writers are stopped.
 for(let attempt=0;attempt<3;attempt++){
  const [pedagogy,history,ledger,practice]=await Promise.all([pedagogyLedger(root,studentId),listHistory(studentId),d02Records(root,studentId),listPractice(studentId)]);
  if(pedagogy.nextSlot&&pedagogy.nextSlot===ledger.nextSlot)throw new D02Conflict("Las cadenas comparten una posición reservada; no se puede acreditar el expediente.");
  const successors=await Promise.all([pedagogy.nextSlot?meta(pedagogy.nextSlot):null,ledger.nextSlot?meta(ledger.nextSlot):null]);
  if(successors.some(Boolean))continue;
  const goals=pedagogy.goals;
  const sources=history.flatMap(s=>s.assets.filter(a=>a.slot!=="playback").map(a=>({id:a.id,sessionId:s.id,kind:"formal-original",sha256:a.sha256,durationMs:a.durationMs,sizeBytes:a.sizeBytes,mimeType:a.mimeType,title:s.title+" · "+a.name,sequence:s.sequence,slot:a.slot,recordedDate:s.recordedAt})));
  const resolved=resolveD02(ledger.events,goals.current,sources,practice,pedagogy.records.filter((r):r is ExchangeRecord=>r.stream==="exchange"));
  const plan=resolved.publication?.request.kind==="publication"&&resolved.publication.request.reportFormat==="longitudinal-v1"?resolved.publication:null;
  const planDecision=plan?currentPlanDecision(pedagogy.items,plan.id):null;
  return{...ledger,pedagogyWriteMode:pedagogy.writeMode,state:{...resolved,corpusInventory:projectCorpusInventory(history,practice,resolved),planDecision,writeMode:ledger.writeMode,languageEnabled:process.env.ABDF_PILOT_LANGUAGE_ENABLED==="1"&&Boolean(process.env.GROQ_API_KEY)}};
 }
 throw new D02Conflict("El expediente cambió durante la consulta; actualiza. No se devuelve un corte mezclado.");
}
export async function listD02(studentId:string){
 if(!uuidOK(studentId))throw new D02Invalid("Asignación inválida.");
 return(await d02Snapshot(studentId,await privateRoot())).state;
}
// Read the actual committed original again before external processing. Never trust a client file ID.
type PilotLanguageSource={id:string;sessionId:string;sha256:string;durationMs:number;sizeBytes:number;mimeType:string;kind:string};
export async function readPilotLanguageOriginal(studentId:string,expected:PilotLanguageSource){
 const root=await privateRoot(),state=(await d02Snapshot(studentId,root)).state;
 const s=state.sources.find((x:PilotLanguageSource)=>x.id===expected.id);
 if(!s||["id","sessionId","sha256","durationMs","sizeBytes","mimeType","kind"].some(k=>s[k]!==expected[k as keyof PilotLanguageSource]))throw new D02Conflict("Original lingüístico cambió.");
 const m=await meta(expected.id);
 if(!m||!privateChild(m,root)||m.appProperties?.studentId!==studentId||m.appProperties?.committed!=="1"||m.appProperties?.sha256!==expected.sha256||Number(m.size)!==expected.sizeBytes||m.mimeType!==expected.mimeType||m.appProperties?.abdfKind!==(expected.kind==="formal-original"?HISTORY_MEDIA:KIND))throw new D02Conflict("Original lingüístico no autorizado.");
 const bytes=Buffer.from(await(await request(API+"/files/"+encodeURIComponent(expected.id)+"?alt=media")).arrayBuffer());
 if(bytes.length!==expected.sizeBytes||createHash("sha256").update(bytes).digest("hex")!==expected.sha256)throw new D02Conflict("Integridad de original lingüístico no acreditada.");
 return bytes;
}
// Student projection only; never return the private D02 snapshot to this caller.
export async function listPublishedD02(studentId:string){
 if(!uuidOK(studentId))throw new D02Invalid("Asignación inválida.");
 return studentD02Report((await d02Snapshot(studentId,await privateRoot())).state);
}
// Read the report and its exact agreement at the same already coordinated
// cut. Return only the student-facing fields, never the D02 or pedagogy ledger.
export async function listStudentReportView(studentId:string){
 if(!uuidOK(studentId))throw new D02Invalid("Asignación inválida.");
 const snapshot=await d02Snapshot(studentId,await privateRoot()),report=studentD02Report(snapshot.state);
 const d=report.status==="published"&&"planId" in report&&snapshot.state.planDecision?.planId===report.planId?snapshot.state.planDecision:null;
 const planDecision:PublishedPlanDecision|null=d?{id:d.id,planId:d.planId,decision:d.decision,note:d.note,requestId:d.requestId}:null;
 return{report,planDecision,catalog:snapshot.state.catalog,writeMode:snapshot.pedagogyWriteMode};
}
// Reserve only an unused Drive ID: no rubric, observation, credential or media is written.
export async function reserveD02Anchor(studentId:string,expectedHead:string){
 if(!uuidOK(studentId)||!hashOK(expectedHead))throw new D02Invalid("Solicitud de ancla inválida.");
 const root=await privateRoot(),before=await d02Snapshot(studentId,root);
 if(before.nextSlot||before.state.head!==expectedHead)throw new D02Conflict("Ancla existente o expediente cambiado. Actualiza y no sustituyas el ancla.");
 const firstSlot=await newDriveId();
 if(firstSlot===root||await meta(firstSlot))throw new D02Conflict("Posición inicial no disponible.");
 const after=await d02Snapshot(studentId,root);
 if(after.nextSlot||after.state.head!==expectedHead||after.legacyDigest!==before.legacyDigest)throw new D02Conflict("El expediente cambió durante la reserva. No se activó el ancla.");
 return{version:2 as const,scopeSha256:d02Scope(root,studentId),legacyHead:before.legacyHead,legacyDigest:before.legacyDigest,firstSlot};
}
export async function appendD02(studentId:string,value:unknown,languageContext:{claim?:string;raw?:unknown;error?:string}|null=null){
 if(!uuidOK(studentId))throw new D02Invalid("Asignación inválida.");
 const req=normalizeD02(value);
 if(["language-request","language-result"].includes(req.kind)&&!languageContext?.claim)throw new D02Invalid("Reserva o resultado externo solo a través del servicio autorizado.");
 const root=await privateRoot(),{events,state,nextSlot}=await d02Snapshot(studentId,root);
 const replay=events.find(e=>e.request.requestId===req.requestId);
 if(replay){if(JSON.stringify(replay.request)!==JSON.stringify(req))throw new D02Conflict("La solicitud ya existe con otro contenido.");return{event:replay,state};}
 if(req.expectedHead!==state.head)throw new D02Conflict("El expediente cambió. Actualiza y vuelve a revisar.");
 if(["source-note","practice-source","interaction-review"].includes(req.kind)){
  if((state.goal?.id??null)!==req.goalId)throw new D02Conflict("El contexto de objetivo vigente cambió.");
 }else if(req.kind!=="withdraw-publication"&&(!state.goal||state.goal.id!==req.goalId))throw new D02Invalid("Se requiere un objetivo publicado y acordado vigente.");
 if(!nextSlot)throw new D02Conflict("Escritura D02 en pausa hasta configurar el ancla de almacenamiento atómico.");
 if(events.length>=D02_LIMIT)throw new D02Conflict("Historial D02 completo; requiere partición explícita.");
 let verifiedPractice:{id:string;sha256:string;sizeBytes:number;mimeType:string;durationMs:number;durationMethod:string;task:string;planAgreementId?:string}|null=null;
 if(req.kind==="practice-source"){
  if(!("sampleId" in req))throw new D02Invalid("Referencia de práctica inválida.");
  const s=state.practiceSamples.find(x=>x.id===req.sampleId);
  if(!s||s.registered)throw new D02Invalid("La práctica no está disponible o ya está acreditada.");
  const m=await meta(s.id);
  if(!m||!privateChild(m,root)||m.appProperties?.studentId!==studentId||m.appProperties?.abdfKind!==KIND||m.appProperties?.committed!=="1")throw new D02Invalid("Original de práctica no autorizado.");
  const current=receipt(m);
  if(current.sha256!==s.sha256||current.sizeBytes!==s.sizeBytes||current.mimeType!==s.mimeType||current.task!==s.task||current.planAgreementId!==s.planAgreementId)throw new D02Conflict("La práctica cambió.");
  const bytes=Buffer.from(await(await request(API+"/files/"+encodeURIComponent(s.id)+"?alt=media")).arrayBuffer());
  if(bytes.length!==s.sizeBytes||createHash("sha256").update(bytes).digest("hex")!==s.sha256)throw new D02Invalid("Integridad del original de práctica no acreditada.");
  let durationMs:number,durationMethod:string;
  try{
   if(["audio/wav","audio/x-wav"].includes(s.mimeType)){durationMs=pcmWaveDuration(bytes);durationMethod="pcm-wave-complete-data-v1";}
   else if(s.mimeType==="audio/ogg"){durationMs=oggOpusDuration(bytes);durationMethod="ogg-opus-granule-packets-v1";}
   else if(s.mimeType==="audio/webm"){durationMs=webmOpusDuration(bytes);durationMethod="webm-opus-packets-delay-v1";}
   else if(historyMimeOK(s.mimeType)){durationMs=validateHistoryMedia(bytes,s.mimeType);durationMethod="existing-historical-structural-v1";}
   else throw new Error("Unsupported");
  }catch{throw new D02Invalid("Duración estructural no acreditada para este formato. La práctica permanece disponible para escucha; no se puntúa ni se cambia el original.");}
  verifiedPractice={id:s.id,sha256:s.sha256,sizeBytes:s.sizeBytes,mimeType:s.mimeType,durationMs,durationMethod,task:current.task,...(current.planAgreementId?{planAgreementId:current.planAgreementId}:{})};
 }
 const payload=prepareD02(req,state,verifiedPractice,languageContext);
 const following=await newDriveId();
 if(following===nextSlot||following===root||events.some(e=>e.id===following)||await meta(following))throw new D02Conflict("Posición sucesora no disponible.");
 const atomic={version:2 as const,nextSlot:following},content=JSON.stringify({actor:"owner",request:req,payload,atomic});
 if(Buffer.byteLength(content)>D02_MAX)throw new D02Invalid("Registro D02 demasiado grande; requiere partición explícita.");
 const digest=createHash("sha256").update(content).digest("hex"),boundary="abdf"+randomBytes(18).toString("hex");
 const metadata={id:nextSlot,name:"abdf-d02-"+req.requestId+".json",mimeType:"application/json",parents:[root],appProperties:{abdfKind:D02_KIND,studentId,requestId:req.requestId,actor:"owner",recordKind:req.kind,sha256:digest,slotVersion:"2"}};
 const body="--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+JSON.stringify(metadata)+"\r\n--"+boundary+"\r\nContent-Type: application/json\r\n\r\n"+content+"\r\n--"+boundary+"--\r\n";
 // Recheck dependent pedagogical facts just before the D02 commit. The
 // streams remain separate; later revisions never relabel historical evidence.
 const pedagogyNow=await pedagogyLedger(root,studentId);
 if((pedagogyNow.goals.current?.publication.id??null)!==req.goalId)throw new D02Conflict("El objetivo vigente cambió; actualiza.");
 if(req.kind==="intervention"&&"planAgreementId" in req&&req.planAgreementId!==undefined){
  const publication=state.publication,decision=publication?currentPlanDecision(pedagogyNow.items,publication.id):null;
  if(!decision||decision.decision!=="agree"||decision.id!==req.planAgreementId)throw new D02Conflict("El acuerdo de práctica vigente cambió; actualiza antes de registrar la intervención.");
 }
 // The sole commit point is provider create at the already pinned ID.
 // A timeout may occur after commit. Read the exact slot, never generate a new one.
 let failure:unknown;
 try{
  const res=await request(UPLOAD+"/files?uploadType=multipart&fields="+encodeURIComponent(FIELDS),{method:"POST",headers:{"Content-Type":"multipart/related; boundary="+boundary},body},[409]);
  if(res.status!==409){const m=await res.json() as Meta;if(m.id!==nextSlot||m.appProperties?.sha256!==digest)throw new Error("Registro D02 no confirmado.");}
 }catch(e){failure=e;}
 const m=await meta(nextSlot);
 if(!m)throw failure||new Error("La posición D02 aún no se puede confirmar; reintenta la misma solicitud.");
 const committed=await readD02Record(m,root,studentId);
 if(!committed.atomic||JSON.stringify(committed.request)!==JSON.stringify(req))throw new D02Conflict("Otro registro ocupó la versión esperada. Conserva el borrador y vuelve a revisar.");
 if(JSON.stringify(committed.payload)!==JSON.stringify(payload))throw new D02Conflict("El registro recuperado no coincide con el contenido calculado.");
 const fresh=await d02Snapshot(studentId,root),confirmed=fresh.events.find(e=>e.id===nextSlot);
 if(!confirmed||confirmed.recordSha256!==committed.recordSha256||JSON.stringify(confirmed.request)!==JSON.stringify(req))throw new Error("Registro D02 no recuperado.");
 return{event:confirmed,state:fresh.state};
}


// Durable teacher consultation receipt, isolated from learner activity/consent/KPI.
export async function recordPreviewConsultation(studentId:string,actor:string,requestId:string){
 if(!uuidOK(studentId)||!uuidOK(requestId)||typeof actor!=="string"||!actor.trim()||actor.length>254)throw new Error("Consulta inválida.");
 const root=await privateRoot(),kind="abdf-preview-audit-v1",actorHash=createHash("sha256").update(actor).digest("hex");
 const filters=[prop("abdfKind",kind),prop("requestId",requestId)];
 const content=JSON.stringify({kind,actor:"owner",actorHash,studentId,requestId,operation:"student-view-read-only"});
 const digest=createHash("sha256").update(content).digest("hex");
 async function verify(m:Meta){
  if(!privateChild(m,root)||m.appProperties?.studentId!==studentId||m.appProperties?.actorHash!==actorHash||m.appProperties?.sha256!==digest||m.mimeType!=="application/json"||Number(m.size)!==Buffer.byteLength(content))throw new Error("Recibo de consulta no coincide.");
  const b=Buffer.from(await(await request(API+"/files/"+encodeURIComponent(m.id)+"?alt=media")).arrayBuffer());
  if(b.toString("utf8")!==content)throw new Error("Recibo de consulta no acreditado.");
  return{id:m.id};
 }
 const existing=await list(root,filters);if(existing.length>1)throw new Error("Consulta duplicada; requiere revisión.");if(existing.length===1)return verify(existing[0]);
 const id=await newDriveId(),boundary="abdf"+randomBytes(18).toString("hex");
 const metadata={id,name:"abdf-preview-"+requestId+".json",mimeType:"application/json",parents:[root],appProperties:{abdfKind:kind,studentId,requestId,actorHash,sha256:digest}};
 const body="--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+JSON.stringify(metadata)+"\r\n--"+boundary+"\r\nContent-Type: application/json\r\n\r\n"+content+"\r\n--"+boundary+"--\r\n";
 const m=await(await request(UPLOAD+"/files?uploadType=multipart&fields="+encodeURIComponent(FIELDS),{method:"POST",headers:{"Content-Type":"multipart/related; boundary="+boundary},body})).json() as Meta;
 if(m.id!==id)throw new Error("Consulta no confirmada.");
 const fresh=await list(root,filters);if(fresh.length!==1||fresh[0].id!==id)throw new Error("Consulta no recuperada.");
 return verify(fresh[0]);
}


/* Secure Delivery v2. Browser-encrypted envelopes, private Drive objects,
 * a single immutable claim for reveal/revoke, and scoped lifecycle cleanup.
 * Retain the original record kind and crypto domain for existing links. */
const NOTE_KIND="abdf-private-note-v1", CLAIM_KIND="abdf-private-note-claim-v1";
const NOTE_TTL=48*60*60*1000, CLAIM_RETENTION=7*24*60*60*1000, NOTE_MAX=8192, SWEEP_BATCH=8;
function canonicalB64(v:unknown,min:number,max:number):v is string{
 if(typeof v!=="string"||v.length>Math.ceil(max*4/3)||!/^[-_A-Za-z0-9]+$/.test(v))return false;
 const b=Buffer.from(v,"base64url");return b.length>=min&&b.length<=max&&b.toString("base64url")===v;
}
type PrivateEnvelope={nonce:string;body:string;proof:string};
type StoredNote={v:1;nonce:string;body:string;proofHash:string;claim:string;expires:number};
function checkEnvelope(value:unknown):PrivateEnvelope{
 const v=value as PrivateEnvelope;
 if(!v||!canonicalB64(v.nonce,12,12)||!canonicalB64(v.body,17,NOTE_MAX)||!canonicalB64(v.proof,32,32))throw new Error("Invalid delivery envelope.");
 return {nonce:v.nonce,body:v.body,proof:v.proof};
}
const noteDigest=(value:string)=>createHash("sha256").update(value).digest("hex");
function deliveryMetadata(m:Meta,root:string,kind:string){
 return privateChild(m,root)&&m.mimeType==="application/json"&&m.appProperties?.abdfKind===kind&&hashOK(m.appProperties.sha256||"")&&(m.sha256Checksum===undefined||m.sha256Checksum===m.appProperties.sha256);
}
async function writePrivateNoteObject(root:string,id:string,kind:string,content:string,extra:Props={}){
 const boundary="abdfnote"+randomBytes(18).toString("hex"),digest=noteDigest(content);
 const metadata={id,name:kind+"-"+id+".json",mimeType:"application/json",parents:[root],appProperties:{abdfKind:kind,sha256:digest,...extra}};
 const body="--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+JSON.stringify(metadata)+"\r\n--"+boundary+"\r\nContent-Type: application/json\r\n\r\n"+content+"\r\n--"+boundary+"--\r\n";
 const r=await request(UPLOAD+"/files?uploadType=multipart&fields="+encodeURIComponent(FIELDS),{method:"POST",headers:{"Content-Type":"multipart/related; boundary="+boundary},body},[409]);
 if(r.status===409)return false;
 const m=await r.json() as Meta;
 if(m.id!==id||!deliveryMetadata(m,root,kind)||m.appProperties?.sha256!==digest)throw new Error("Delivery write not confirmed.");
 const fresh=await meta(id);
 if(!fresh||fresh.id!==id||!deliveryMetadata(fresh,root,kind)||fresh.appProperties?.sha256!==digest||Number(fresh.size)!==Buffer.byteLength(content))throw new Error("Delivery read-back not confirmed.");
 const checked=await readDeliveryObject(root,id,kind);if(!checked||checked.m.appProperties?.sha256!==digest)throw new Error("Delivery bytes not confirmed.");
 return true;
}
async function readDeliveryObject(root:string,id:string,kind:string){
 const m=await meta(id);
 if(!m||m.id!==id||!deliveryMetadata(m,root,kind))return null;
 if(!Number.isSafeInteger(Number(m.size))||Number(m.size)<=0||Number(m.size)>12000)throw new Error("Invalid delivery object.");
 const media=await request(API+"/files/"+encodeURIComponent(id)+"?alt=media",{},[404]); if(media.status===404)return null; const raw=await media.text();
 if(Buffer.byteLength(raw)!==Number(m.size)||noteDigest(raw)!==m.appProperties?.sha256)throw new Error("Delivery integrity failure.");
 return {m,data:JSON.parse(raw)};
}
async function readPrivateNote(root:string,id:string):Promise<{m:Meta;data:StoredNote}|null>{
 const record=await readDeliveryObject(root,id,NOTE_KIND);
 if(!record)return null;
 const n=record.data;
 if(!n||n.v!==1||!canonicalB64(n.nonce,12,12)||!canonicalB64(n.body,17,NOTE_MAX)||!hashOK(n.proofHash)||!idOK(n.claim)||n.claim===id||n.claim===root||!Number.isSafeInteger(n.expires))throw new Error("Invalid stored delivery.");
 return {m:record.m,data:n};
}
// Only delete a freshly revalidated, exact managed object; never unrelated Drive data.
async function deleteDeliveryObject(root:string,m:Meta,kind:string){
 const fresh=await meta(m.id);
 if(!fresh)return true;
 if(fresh.id!==m.id||!deliveryMetadata(fresh,root,kind)||fresh.appProperties?.sha256!==m.appProperties?.sha256)return false;
 await request(API+"/files/"+encodeURIComponent(m.id),{method:"DELETE"},[404]);
 return await meta(m.id)===null;
}
export async function createPrivateNote(value:unknown,now=Date.now()){
 const v=checkEnvelope(value),root=await privateRoot(),id=await newDriveId(),claim=await newDriveId();
 if(id===claim||id===root||claim===root||await meta(id)||await meta(claim))throw new Error("Delivery slots not available.");
 const expires=now+NOTE_TTL;
 const content=JSON.stringify({v:1,nonce:v.nonce,body:v.body,proofHash:noteDigest(v.proof),claim,expires});
 if(!await writePrivateNoteObject(root,id,NOTE_KIND,content,{expires:String(expires)}))throw new Error("Delivery already exists.");
 return {id,expires};
}
async function claimPrivateNote(id:string,proof:string,outcome:"opened"|"revoked",now?:number){
 const clock=()=>now??Date.now();
 if(!idOK(id)||!canonicalB64(proof,32,32))return null;
 const root=await privateRoot(),record=await readPrivateNote(root,id);
 if(!record)return null;
 const n=record.data;
 if(n.expires<=clock()||!timingSafeEqual(Buffer.from(n.proofHash,"hex"),Buffer.from(noteDigest(proof),"hex"))||await meta(n.claim))return null;
 if(n.expires<=clock())return null;
 // A timeout or ambiguous read-back never authorizes another disclosure.
 // Reveal and revoke compete on exactly the same provider-generated ID.
 if(!await writePrivateNoteObject(root,n.claim,CLAIM_KIND,JSON.stringify({v:1,note:id,claimedAt:clock(),outcome,expires:n.expires}),{slotVersion:"2",note:id,expires:String(n.expires)}))return null;
 // The claim remains even when erasure fails; a later sweep can remove ciphertext.
 try{await deleteDeliveryObject(root,record.m,NOTE_KIND);}catch{/* bounded later cleanup */}
 return outcome==="opened"&&n.expires<=clock()?null:{nonce:n.nonce,body:n.body};
}
export async function revealPrivateNote(id:string,proof:string,now?:number){return claimPrivateNote(id,proof,"opened",now);}
export async function revokePrivateNote(id:string,proof:string,now?:number){return Boolean(await claimPrivateNote(id,proof,"revoked",now));}
async function deliverySweepPage(root:string,kind:string,cutoff:number){
 const qs=new URLSearchParams({q:["'"+root+"' in parents","trashed=false",prop("abdfKind",kind),"createdTime <= '"+new Date(cutoff).toISOString()+"'"].join(" and "),pageSize:String(SWEEP_BATCH),fields:"nextPageToken,files("+FIELDS+")"});
 const page=await(await request(API+"/files?"+qs)).json() as {files?:Meta[];nextPageToken?:string};
 return {files:(page.files||[]).slice(0,SWEEP_BATCH),more:Boolean(page.nextPageToken)||(page.files||[]).length>SWEEP_BATCH};
}
export async function cleanupPrivateNotes(now=Date.now()){
 const root=await privateRoot();
 const [notes,claims]=await Promise.all([deliverySweepPage(root,NOTE_KIND,now-NOTE_TTL),deliverySweepPage(root,CLAIM_KIND,now-CLAIM_RETENTION)]);
 let deleted=0,retained=0,failed=0;
 for(const m of notes.files){
  try{if(!deliveryMetadata(m,root,NOTE_KIND)||!m.createdTime||!Number.isFinite(Date.parse(m.createdTime))||Date.parse(m.createdTime)>now-NOTE_TTL){retained++;continue;}
   const fresh=await readPrivateNote(root,m.id);if(!fresh||fresh.data.expires>now){retained++;continue;}
   if(await deleteDeliveryObject(root,fresh.m,NOTE_KIND))deleted++;else failed++;
  }catch{failed++;}
 }
 for(const m of claims.files){
  try{if(!deliveryMetadata(m,root,CLAIM_KIND)||!m.createdTime||!Number.isFinite(Date.parse(m.createdTime))||Date.parse(m.createdTime)>now-CLAIM_RETENTION){retained++;continue;}
   const fresh=await readDeliveryObject(root,m.id,CLAIM_KIND),n=fresh?.data;
   // Keep the tombstone while the payload exists, and for at least seven days.
   if(!fresh||!n||n.v!==1||!idOK(n.note)||n.note===m.id||n.note===root||!Number.isSafeInteger(n.claimedAt)||n.claimedAt>now-CLAIM_RETENTION||(n.expires!==undefined&&(!Number.isSafeInteger(n.expires)||n.expires>now))||await meta(n.note)){retained++;continue;}
   if(await deleteDeliveryObject(root,fresh.m,CLAIM_KIND))deleted++;else failed++;
  }catch{failed++;}
 }
 return {deleted,retained,failed,more:notes.more||claims.more};
}
