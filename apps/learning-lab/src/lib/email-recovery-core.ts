import {createHash,createHmac,randomBytes,timingSafeEqual} from "node:crypto";
export type Credential={username:string;passwordHash:string;forcePasswordChange:boolean};
export type RecoveryAccount={key:string;username:string;email:string;baselineTag:string};
export type RecoveryConfig={version:1;firstSlot:string;origin:string;accounts:RecoveryAccount[]};
export type JournalStore={read(id:string):Promise<string|null>;reserve():Promise<string>;create(id:string,content:string):Promise<boolean>};
const MAX_EVENTS=256,WINDOW=15*60*1000,TTL=15*60*1000;
const hex=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const slot=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9_-]{5,200}$/.test(v);
const passwordHash=(v:unknown):v is string=>typeof v==="string"&&/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/i.test(v);
export const normalized=(s:string)=>s.trim().toLowerCase();
const accountKey=(s:string)=>s==="owner"||/^student-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
export const validEmail=(v:unknown):v is string=>typeof v==="string"&&v.length<=254&&/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,63}$/.test(v);
const hash=(v:string)=>createHash("sha256").update(v).digest("hex");
const mac=(secret:string,label:string,v:unknown)=>{if(secret.length<32)throw Error("Configuración de seguridad inválida.");return createHmac("sha256",secret).update("abdf:email-recovery:v1:"+label+":").update(JSON.stringify(v)).digest("hex");};
const eq=(a:string,b:string)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
const keys=(v:object,s:string)=>Object.keys(v).sort().join(",")===s;
export function credentialTag(key:string,c:Credential,secret:string){if(!accountKey(key)||!c.username||!passwordHash(c.passwordHash)||typeof c.forcePasswordChange!=="boolean")throw Error("Credencial inválida.");return mac(secret,"credential",[key,normalized(c.username),c.passwordHash,c.forcePasswordChange]);}
export function parseRecoveryConfig(raw:string|undefined):RecoveryConfig|null{
 if(!raw)return null;
 const v=JSON.parse(raw) as RecoveryConfig;
 if(!v||!keys(v,"accounts,firstSlot,origin,version")||v.version!==1||!slot(v.firstSlot)||typeof v.origin!=="string"||!Array.isArray(v.accounts)||v.accounts.length<1||v.accounts.length>31)throw Error("Configuración de recuperación inválida.");
 const origin=new URL(v.origin);if(origin.protocol!=="https:"||origin.origin!==v.origin||origin.username||origin.password)throw Error("Origen de recuperación inválido.");
 for(const a of v.accounts){if(!a||!keys(a,"baselineTag,email,key,username")||typeof a.key!=="string"||!accountKey(a.key)||!hex(a.baselineTag)||typeof a.username!=="string"||a.username!==normalized(a.username)||a.username.length<1||a.username.length>254||!validEmail(a.email)||a.email!==normalized(a.email))throw Error("Cuenta de recuperación inválida.");}
 if(new Set(v.accounts.map(a=>a.key)).size!==v.accounts.length||new Set(v.accounts.map(a=>a.email)).size!==v.accounts.length||new Set(v.accounts.map(a=>a.username)).size!==v.accounts.length)throw Error("Asignación de recuperación duplicada.");
 const aliases=new Map<string,string>();for(const a of v.accounts)for(const identity of new Set([a.username,a.email])){const k=(a.key==="owner"?"owner:":"student:")+identity;if(aliases.has(k)&&aliases.get(k)!==a.key)throw Error("Identidad de recuperación ambigua.");aliases.set(k,a.key);}
 return v;
}
type Issue={kind:"issue";at:number;origin:string;subject:string;key:string|null;tag:string|null;digest:string|null;expiresAt:number};
type Rotation={kind:"rotate";at:number;key:string;expectedTag:string;newHash:string;newTag:string;resetDigest:string|null};
type Event=Issue|Rotation;
type Entry={version:1;previous:string;next:string;event:Event;signature:string};
type State={tag:string;newHash:string|null;latest:Issue|null};
export class RecoveryDenied extends Error{}
const denied=()=>new RecoveryDenied("La solicitud de restablecimiento no es válida o ya expiró.");
const tokenOK=(v:string)=>/^[A-Za-z0-9_-]{43}$/.test(v)&&Buffer.from(v,"base64url").length===32&&Buffer.from(v,"base64url").toString("base64url")===v;
export function makeRecoveryJournal(config:RecoveryConfig,secret:string,store:JournalStore,clock=()=>Date.now()){
 const accounts=new Map(config.accounts.map(a=>[a.key,a]));
 const scope=mac(secret,"scope",config);
 async function snapshot(){
  const state=new Map<string,State>(config.accounts.map(a=>[a.key,{tag:a.baselineTag,newHash:null,latest:null}]));
  const issues:Issue[]=[];const seen=new Set<string>();let current=config.firstSlot,previous=scope,count=0;
  for(;;){
   if(seen.has(current))throw Error("Cadena de recuperación inválida.");
   const raw=await store.read(current);if(raw===null)return {state,issues,head:current,previous,count};
   if(count>=MAX_EVENTS||Buffer.byteLength(raw)>8192)throw Error("Registro de recuperación fuera de límites.");
   const e=JSON.parse(raw) as Entry;
   if(!e||!keys(e,"event,next,previous,signature,version")||e.version!==1||e.previous!==previous||!slot(e.next)||e.next===current||!hex(e.signature)||!eq(e.signature,mac(secret,"entry",[current,e.previous,e.next,e.event])))throw Error("Integridad de recuperación no acreditada.");
   const x=e.event;if(!x||!Number.isSafeInteger(x.at)||x.at<=0)throw Error("Evento de recuperación inválido.");
   if(x.kind==="issue"){
    if(!keys(x,"at,digest,expiresAt,key,kind,origin,subject,tag")||!hex(x.origin)||!hex(x.subject)||x.expiresAt!==x.at+TTL)throw Error("Solicitud inválida.");
    if(x.key===null){if(x.tag!==null||x.digest!==null)throw Error("Solicitud anónima inválida.");}
    else{const s=state.get(x.key);if(!s||x.tag!==s.tag||!hex(x.digest))throw Error("Vinculación de solicitud inválida.");s.latest=x;}
    issues.push(x);
   }else if(x.kind==="rotate"){
    const a=accounts.get(x.key),s=state.get(x.key);
    if(!keys(x,"at,expectedTag,key,kind,newHash,newTag,resetDigest")||!a||!s||x.expectedTag!==s.tag||!passwordHash(x.newHash)||x.newTag!==credentialTag(x.key,{username:a.username,passwordHash:x.newHash,forcePasswordChange:false},secret))throw Error("Rotación inválida.");
    if(x.resetDigest!==null&&(!hex(x.resetDigest)||!s.latest||s.latest.digest!==x.resetDigest||s.latest.tag!==s.tag||x.at<s.latest.at||x.at>=s.latest.expiresAt))throw Error("Autorización de recuperación inválida.");
    s.tag=x.newTag;s.newHash=x.newHash;s.latest=null;
   }else throw Error("Evento no reconocido.");
   seen.add(current);previous=hash(raw);current=e.next;count++;
  }
 }
 function active<T extends Credential>(key:string,base:T,s:Awaited<ReturnType<typeof snapshot>>):T{
  const a=accounts.get(key),v=s.state.get(key);
  if(!a||!v)return base;
  if(normalized(base.username)!==a.username||!eq(credentialTag(key,base,secret),a.baselineTag))throw Error("La credencial de origen cambió; recuperación suspendida.");
  const result=v.newHash?{...base,passwordHash:v.newHash,forcePasswordChange:false}:base;
  if(!eq(credentialTag(key,result,secret),v.tag))throw Error("La credencial activa no coincide.");
  return result;
 }
 async function append(s:Awaited<ReturnType<typeof snapshot>>,event:Event,deadline?:number){
  if(s.count>=MAX_EVENTS)throw Error("Límite de registro de recuperación alcanzado.");
  const next=await store.reserve();if(!slot(next)||next===s.head||await store.read(next)!==null)throw Error("Reserva de recuperación inválida.");
  const record:Entry={version:1,previous:s.previous,next,event,signature:mac(secret,"entry",[s.head,s.previous,next,event])};
  const raw=JSON.stringify(record);
  if(deadline!==undefined&&clock()>=deadline)throw denied();
  try{await store.create(s.head,raw);}catch{/* Ambiguous commit is resolved by exact-slot read-back. */}
  const saved=await store.read(s.head);
  if(saved===null)throw Error("No se confirmó la persistencia de recuperación.");
  return saved===raw;
 }
 function resolve(role:"owner"|"student",identifier:string){const v=normalized(identifier);return config.accounts.find(a=>(role==="owner"?a.key==="owner":a.key.startsWith("student-"))&&(a.username===v||a.email===v))??null;}
 async function issue(role:"owner"|"student",identifier:string,origin:string,base:Credential|null){
  const a=resolve(role,identifier);
  for(let retry=0;retry<3;retry++){
   const s=await snapshot(),now=clock(),source=mac(secret,"source",origin),subject=mac(secret,"subject",a?.key??[role,normalized(identifier)]);
   const recent=s.issues.filter(x=>x.at>=now-WINDOW&&x.at<=now+60000);
   if(recent.length>=12||recent.filter(x=>x.origin===source).length>=3||recent.filter(x=>x.subject===subject).length>=2||s.count>=MAX_EVENTS-8)return null;
   let permitted=false;if(a&&base){try{active(a.key,base,s);permitted=true;}catch{/* invalid mapping is not disclosed */}}
   const token=randomBytes(32).toString("base64url");
   const event:Issue={kind:"issue",at:now,origin:source,subject,key:permitted?a!.key:null,tag:permitted?s.state.get(a!.key)!.tag:null,digest:permitted?hash(token):null,expiresAt:now+TTL};
   if(await append(s,event))return permitted?{key:a!.key,email:a!.email,token,expiresAt:event.expiresAt}:null;
  }
  return null;
 }
 async function find(token:string){if(!tokenOK(token))return null;const s=await snapshot(),d=hash(token),now=clock();for(const [key,v] of s.state){if(v.latest?.digest&&eq(v.latest.digest,d)&&v.latest.tag===v.tag&&v.latest.at<=now&&now<v.latest.expiresAt)return accounts.get(key)??null;}return null;}
 async function rotate<T extends Credential>(key:string,base:T,expected:T,newHash:string,token?:string){
  if(!accounts.has(key)||!passwordHash(newHash))throw denied();
  if(token!==undefined&&!tokenOK(token))throw denied();
  for(let retry=0;retry<3;retry++){
   const s=await snapshot(),c=active(key,base,s),tag=credentialTag(key,c,secret),now=clock(),v=s.state.get(key)!;
   if(!eq(tag,credentialTag(key,expected,secret)))throw denied();
   const resetDigest=token===undefined?null:hash(token);
   if(resetDigest!==null&&(!v.latest?.digest||!eq(v.latest.digest,resetDigest)||v.latest.tag!==tag||v.latest.at>now||v.latest.expiresAt<=now))throw denied();
   const next={...c,passwordHash:newHash,forcePasswordChange:false};
   const newTag=credentialTag(key,next,secret);
   if(await append(s,{kind:"rotate",at:now,key,expectedTag:tag,newHash,newTag,resetDigest},resetDigest===null?undefined:v.latest!.expiresAt)){
    if(!eq(credentialTag(key,active(key,base,await snapshot()),secret),newTag))throw Error("Rotación no recuperada.");
    return next;
   }
  }
  throw denied();
 }
 return {resolve,issue,find,rotate,active:async<T extends Credential>(key:string,base:T)=>active(key,base,await snapshot())};
}
