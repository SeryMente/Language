import {createHash,createHmac,randomBytes,createCipheriv,createDecipheriv} from "node:crypto";

const API="https://www.googleapis.com/drive/v3";
const UPLOAD="https://www.googleapis.com/upload/drive/v3";
const FIELDS="id,name,mimeType,size,parents,shared,trashed,appProperties,createdTime,sha256Checksum,permissions(type,role)";
const FOLDER="application/vnd.google-apps.folder";
export const PILOT_MAX=25*1024*1024;
export const PILOT_CHUNK=1024*1024;
export const NOTICE="abdf-pilot-audio-v1";
export const TASK="john4-well-v1";
const KIND="abdf-practice-v1";
type Props=Record<string,string>;
type Meta={id:string;name:string;mimeType:string;size?:string;parents?:string[];shared?:boolean;trashed?:boolean;appProperties?:Props;createdTime?:string;sha256Checksum?:string;permissions?:{type:string;role:string}[]};
export type Sample={id:string;draftId:string;studentId:string;mimeType:string;sizeBytes:number;sha256:string;createdAt:string;task:string};
type Init={draftId:string;studentId:string;mimeType:string;sizeBytes:number;sha256:string;noticeVersion:string;recording:boolean;storage:boolean};
type Ticket={id:string;root:string;location:string;studentId:string;draftId:string;mimeType:string;sizeBytes:number;sha256:string;exp:number};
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
 if(p.abdfKind!==KIND||p.committed!=="1"||p.task!==TASK||p.notice!==NOTICE||!uuidOK(p.studentId||"")||!uuidOK(p.draftId||"")||!hashOK(p.sha256||"")||(m.sha256Checksum!==undefined&&m.sha256Checksum!==p.sha256)||!normalizeAudioMime(m.mimeType)||!Number.isSafeInteger(size)||size<=0||size>PILOT_MAX||!m.createdTime)throw new Error("Recibo de evidencia inválido.");
 return {id:m.id,draftId:p.draftId,studentId:p.studentId,mimeType:m.mimeType,sizeBytes:size,sha256:p.sha256,createdAt:m.createdTime,task:p.task};
}
function urlOK(location:string){
 try{const u=new URL(location);return u.protocol==="https:"&&u.hostname==="www.googleapis.com"&&u.port===""&&u.pathname==="/upload/drive/v3/files"&&u.searchParams.has("upload_id")&&!u.username&&!u.password;}catch{return false;}
}
function ticketKey(){const secret=env("APP_SESSION_SECRET");if(secret.length<32)throw new Error("Sesión de aplicación sin configurar.");return createHmac("sha256",secret).update("abdf:pilot-upload:v1").digest();}
function seal(t:Ticket){const iv=randomBytes(12);const c=createCipheriv("aes-256-gcm",ticketKey(),iv);const data=Buffer.concat([c.update(JSON.stringify(t)),c.final()]);return Buffer.concat([iv,c.getAuthTag(),data]).toString("base64url");}
function open(token:string,studentId:string):Ticket{
 try{
  if(token.length>8192)throw new Error();
  const b=Buffer.from(token,"base64url");if(b.length<29||b.toString("base64url")!==token)throw new Error();
  const d=createDecipheriv("aes-256-gcm",ticketKey(),b.subarray(0,12));d.setAuthTag(b.subarray(12,28));
  const t=JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]).toString("utf8")) as Ticket;
  if(t.studentId!==studentId||!uuidOK(t.draftId)||!idOK(t.id)||!idOK(t.root)||!hashOK(t.sha256)||!urlOK(t.location)||!normalizeAudioMime(t.mimeType)||!Number.isSafeInteger(t.sizeBytes)||t.sizeBytes<=0||t.sizeBytes>PILOT_MAX||!Number.isSafeInteger(t.exp)||t.exp<=Date.now())throw new Error();
  return t;
 }catch{throw new Error("La sesión de carga no es válida o expiró. Reintenta desde la toma.");}
}
function validateInit(x:Init){
 if(!uuidOK(x.studentId)||!uuidOK(x.draftId)||!hashOK(x.sha256)||!Number.isSafeInteger(x.sizeBytes)||x.sizeBytes<=0||x.sizeBytes>PILOT_MAX||!normalizeAudioMime(x.mimeType)||x.noticeVersion!==NOTICE||x.recording!==true||x.storage!==true)throw new Error("La muestra o el consentimiento no son válidos.");
}
export async function beginPractice(x:Init){
 validateInit(x);
 const root=await privateRoot();
 const matches=await list(root,[prop("abdfKind",KIND),prop("studentId",x.studentId),prop("draftId",x.draftId),prop("committed","1")]);
 if(matches.length>1)throw new Error("Hay recibos duplicados; se requiere revisión del expediente.");
 if(matches.length===1){const r=receipt(matches[0]);if(r.sha256!==x.sha256||r.sizeBytes!==x.sizeBytes||r.mimeType!==x.mimeType)throw new Error("La toma existente no corresponde al reintento.");return {done:true as const,sample:r};}
 const id=await newDriveId();
 const p:Props={abdfKind:KIND,studentId:x.studentId,draftId:x.draftId,sha256:x.sha256,committed:"0",task:TASK,notice:NOTICE};
 const r=await request(UPLOAD+"/files?uploadType=resumable&fields="+encodeURIComponent(FIELDS),{method:"POST",headers:{"Content-Type":"application/json; charset=UTF-8","X-Upload-Content-Type":x.mimeType,"X-Upload-Content-Length":String(x.sizeBytes)},body:JSON.stringify({id,name:"abdf-"+x.draftId,mimeType:x.mimeType,parents:[root],appProperties:p,description:JSON.stringify({task:TASK,recordingConsent:true,storageConsent:true,externalProcessingConsent:false,notice:NOTICE,acceptedAt:new Date().toISOString()})})});
 const location=r.headers.get("Location");
 if(!location||!urlOK(location))throw new Error("Drive no devolvió una sesión de carga válida.");
 return {done:false as const,token:seal({id,root,location,studentId:x.studentId,draftId:x.draftId,mimeType:x.mimeType,sizeBytes:x.sizeBytes,sha256:x.sha256,exp:Date.now()+2*60*60*1000}),nextOffset:0,chunkBytes:PILOT_CHUNK};
}
async function finalize(t:Ticket,m:Meta){
 const p=m.appProperties||{};
 if(m.id!==t.id||!privateChild(m,t.root)||p.abdfKind!==KIND||p.studentId!==t.studentId||p.draftId!==t.draftId||p.sha256!==t.sha256||p.task!==TASK||p.notice!==NOTICE||m.mimeType!==t.mimeType||Number(m.size)!==t.sizeBytes)throw new Error("La evidencia recibida no corresponde a la toma autorizada.");
 if(p.committed==="1")return {done:true as const,sample:receipt(m)};
 const r=await request(API+"/files/"+encodeURIComponent(t.id)+"?alt=media");
 const bytes=Buffer.from(await r.arrayBuffer());
 if(bytes.length!==t.sizeBytes||createHash("sha256").update(bytes).digest("hex")!==t.sha256||!supportedAudioHeader(bytes,t.mimeType))throw new Error("No se acreditó integridad o formato de la muestra. No se publicó.");
 const after=await(await request(API+"/files/"+encodeURIComponent(t.id)+"?fields="+encodeURIComponent(FIELDS),{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({appProperties:{...p,committed:"1"}})})).json() as Meta;
 if(!privateChild(after,t.root))throw new Error("No se acreditó privacidad después de registrar la toma.");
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
 const samples=rows.map(receipt);
 if(new Set(samples.map(s=>s.draftId)).size!==samples.length)throw new Error("Expediente con duplicados; requiere revisión.");
 return samples;
}
export async function practiceAudio(id:string,studentId:string,range:string|null){
 if(!uuidOK(studentId))return new Response(null,{status:404});
 const root=await privateRoot();const m=await meta(id);
 if(!m||!privateChild(m,root)||m.appProperties?.studentId!==studentId||m.appProperties?.abdfKind!==KIND||m.appProperties?.committed!=="1")return new Response(null,{status:404});
 const s=receipt(m);const headers:Record<string,string>={};if(range){if(!/^bytes=(?:\d+-\d*|-\d+)$/.test(range))return new Response(null,{status:416});headers.Range=range;}
 const r=await request(API+"/files/"+encodeURIComponent(s.id)+"?alt=media",{headers},[416]);
 const out=new Headers({"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Type":s.mimeType,"Content-Disposition":"inline","Accept-Ranges":"bytes"});
 for(const k of ["content-range","content-length"])if(r.headers.has(k))out.set(k,r.headers.get(k)!);
 return new Response(r.body,{status:r.status,headers:out});
}
type Role="owner"|"student";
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
const EXCHANGE_KIND="abdf-exchange-v1";
export type ExchangeInput=
 |{kind:"word";requestId:string;sampleId:string|null;word:string;context:string}
 |{kind:"feedback";requestId:string;sampleId:string;observation:string;nextStep:string;action:"continue"|"more-evidence"};
export type Exchange=ExchangeInput&{id:string;studentId:string;createdAt:string};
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
 if(p.kind==="word")return{kind:"word",requestId,sampleId,word:boundedText(p.word,1,120),context:boundedText(p.context??"",0,500)};
 if(p.kind==="feedback"&&sampleId&&(p.action==="continue"||p.action==="more-evidence"))return{kind:"feedback",requestId,sampleId,observation:boundedText(p.observation,1,1800),nextStep:boundedText(p.nextStep,1,600),action:p.action};
 throw new ExchangeInvalid("Intercambio inválido.");
}
const exchangeFilters=(studentId:string)=>[prop("abdfKind",EXCHANGE_KIND),prop("studentId",studentId)];
async function exchangeSample(root:string,studentId:string,sampleId:string){
 const m=await meta(sampleId);
 if(!m||!privateChild(m,root)||m.appProperties?.abdfKind!==KIND||m.appProperties.studentId!==studentId||m.appProperties.committed!=="1")throw new ExchangeInvalid("La muestra no pertenece al expediente asignado.");
 return receipt(m);
}
async function readExchange(m:Meta,root:string,studentId:string):Promise<Exchange>{
 const p=m.appProperties||{},size=Number(m.size);
 if(!privateChild(m,root)||p.abdfKind!==EXCHANGE_KIND||p.studentId!==studentId||m.mimeType!=="application/json"||!uuidOK(p.requestId||"")||!hashOK(p.sha256||"")||!Number.isSafeInteger(size)||size<1||size>16384||!m.createdTime||!Number.isFinite(Date.parse(m.createdTime)))throw new Error("Intercambio privado inválido.");
 const r=await request(API+"/files/"+encodeURIComponent(m.id)+"?alt=media");
 const bytes=Buffer.from(await r.arrayBuffer());
 if(bytes.length!==size||createHash("sha256").update(bytes).digest("hex")!==p.sha256||(m.sha256Checksum!==undefined&&m.sha256Checksum!==p.sha256))throw new Error("Integridad del intercambio no acreditada.");
 const data=exchangeInput(JSON.parse(bytes.toString("utf8")));
 if(data.requestId!==p.requestId||data.kind!==p.exchangeKind||JSON.stringify(data)!==bytes.toString("utf8"))throw new Error("Metadatos del intercambio no coinciden.");
 return{...data,id:m.id,studentId,createdAt:m.createdTime};
}
export async function listExchanges(studentId:string){
 if(!uuidOK(studentId))throw new ExchangeInvalid("Asignación inválida.");
 const root=await privateRoot(),rows=await list(root,exchangeFilters(studentId));
 if(rows.length>200)throw new Error("El intercambio requiere paginación adicional; no se entrega una lista parcial.");
 const result:Exchange[]=[];
 for(const m of rows)result.push(await readExchange(m,root,studentId));
 if(new Set(result.map(x=>x.requestId)).size!==result.length)throw new Error("Intercambios duplicados; requieren revisión.");
 return result.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id));
}
export async function appendExchange(studentId:string,role:"owner"|"student",value:unknown):Promise<Exchange>{
 if(!uuidOK(studentId))throw new ExchangeInvalid("Asignación inválida.");
 const input=exchangeInput(value);
 if((role==="owner"&&input.kind!=="feedback")||(role==="student"&&input.kind!=="word"))throw new ExchangeInvalid("El rol no puede publicar este intercambio.");
 const root=await privateRoot();
 if(input.sampleId)await exchangeSample(root,studentId,input.sampleId);
 const content=JSON.stringify(input),digest=createHash("sha256").update(content).digest("hex");
 if(Buffer.byteLength(content)>16384)throw new ExchangeInvalid("Intercambio demasiado grande.");
 const filters=[...exchangeFilters(studentId),prop("requestId",input.requestId)];
 const existing=await list(root,filters);
 if(existing.length>1)throw new ExchangeConflict("Identificador duplicado; requiere revisión.");
 if(existing.length===1){
  if(existing[0].appProperties?.sha256!==digest)throw new ExchangeConflict("La solicitud ya existe con otro contenido.");
  return readExchange(existing[0],root,studentId);
 }
 const id=await newDriveId(),boundary="abdf"+randomBytes(18).toString("hex");
 const metadata={id,name:"abdf-exchange-"+input.requestId+".json",mimeType:"application/json",parents:[root],appProperties:{abdfKind:EXCHANGE_KIND,studentId,requestId:input.requestId,exchangeKind:input.kind,sha256:digest}};
 const body="--"+boundary+"\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n"+JSON.stringify(metadata)+"\r\n--"+boundary+"\r\nContent-Type: application/json\r\n\r\n"+content+"\r\n--"+boundary+"--\r\n";
 const m=await(await request(UPLOAD+"/files?uploadType=multipart&fields="+encodeURIComponent(FIELDS),{method:"POST",headers:{"Content-Type":"multipart/related; boundary="+boundary},body})).json() as Meta;
 if(m.id!==id||m.appProperties?.sha256!==digest)throw new Error("La publicación no está confirmada.");
 const confirmed=await list(root,filters);
 if(confirmed.length!==1||confirmed[0].id!==id)throw new ExchangeConflict("No se acreditó una publicación única; consulta el expediente.");
 return readExchange(confirmed[0],root,studentId);
}
