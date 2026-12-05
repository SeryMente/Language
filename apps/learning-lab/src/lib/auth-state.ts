import {createHash,createHmac,randomBytes,timingSafeEqual} from "node:crypto";
import type {Pool,PoolClient} from "pg";
import {credentialTag,parseRecoveryConfig,normalized,RecoveryDenied,type Credential,type RecoveryAccount} from "./email-recovery-core.ts";
export type AuthStateConfig={version:2;origin:string;accounts:RecoveryAccount[]};
type Queryable=Pick<Pool|PoolClient,"query">;
type Row={account_key:string;baseline_tag:string;active_tag:string;rotated_hash:string|null};
type Purpose="login-global"|"login-ip"|"login-pair"|"login-account"|"recover-global"|"recover-ip"|"recover-account"|"complete-global"|"complete-ip";
const TTL=15*60;
const digest=(value:string)=>createHash("sha256").update(value).digest("hex");
const hex=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const hashOK=(v:string)=>/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(v);
const tokenOK=(v:string)=>/^[A-Za-z0-9_-]{43}$/.test(v)&&Buffer.from(v,"base64url").length===32&&Buffer.from(v,"base64url").toString("base64url")===v;
const equal=(a:string,b:string)=>a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const denied=()=>new RecoveryDenied("Restablecimiento no válido o vencido.");
export function parseAuthStateConfig(raw:string|undefined):AuthStateConfig|null{
 if(!raw)return null;
 const v=JSON.parse(raw);
 if(!v||Object.keys(v).sort().join(",")!=="accounts,origin,version"||v.version!==2)throw Error("Invalid auth state configuration");
 const prior=parseRecoveryConfig(JSON.stringify({version:1,firstSlot:"unused-v2",origin:v.origin,accounts:v.accounts}));
 if(!prior||!prior.accounts.some(a=>a.key==="owner"))throw Error("Missing owner binding");
 return {version:2,origin:prior.origin,accounts:prior.accounts.map(a=>({key:a.key,username:a.username,email:a.email,baselineTag:a.baselineTag})).sort((a,b)=>a.key.localeCompare(b.key))};
}
export function authStateScope(config:AuthStateConfig,secret:string){
 if(secret.length<32)throw Error("Invalid security configuration");
 return createHmac("sha256",secret).update("abdf:auth-state:v2:").update(JSON.stringify(config)).digest("hex");
}
export function makeAuthState(db:Queryable,config:AuthStateConfig,secret:string){
 const scope=authStateScope(config,secret),accounts=new Map(config.accounts.map(a=>[a.key,a]));
 const bucket=(purpose:Purpose,value:string)=>createHmac("sha256",secret).update("abdf:budget:v2:"+purpose+":").update(value).digest().readUInt32BE(0)%2048;
 async function row(key:string):Promise<Row>{
  const result=await db.query<Row>("SELECT account_key,baseline_tag,active_tag,rotated_hash FROM abdf_auth_v2.credential WHERE scope_tag=$1 AND account_key=$2",[scope,key]);
  if(result.rows.length!==1)throw Error("Auth state unavailable");
  return result.rows[0];
 }
 function materialize<T extends Credential>(key:string,base:T,r:Row):T{
  const a=accounts.get(key);
  if(!a||normalized(base.username)!==a.username||!hex(r.baseline_tag)||!hex(r.active_tag)||!equal(a.baselineTag,r.baseline_tag)||!equal(a.baselineTag,credentialTag(key,base,secret)))throw Error("Auth binding mismatch");
  if(r.rotated_hash!==null&&!hashOK(r.rotated_hash))throw Error("Auth state integrity failure");
  const active=r.rotated_hash===null?base:{...base,passwordHash:r.rotated_hash,forcePasswordChange:false};
  if(!equal(credentialTag(key,active,secret),r.active_tag))throw Error("Auth state integrity failure");
  return active;
 }
 async function active<T extends Credential>(key:string,base:T){return materialize(key,base,await row(key));}
 function resolve(role:"owner"|"student",identifier:string){
  const v=normalized(identifier);
  return config.accounts.find(a=>(role==="owner"?a.key==="owner":a.key.startsWith("student-"))&&(a.username===v||a.email===v))??null;
 }
 async function budget(purpose:Purpose,value:string,limit:number,seconds:number){
  const result=await db.query("INSERT INTO abdf_auth_v2.budget AS b (scope_tag,purpose,bucket,window_start,hits) VALUES ($1,$2,$3,clock_timestamp(),1) ON CONFLICT(scope_tag,purpose,bucket) DO UPDATE SET window_start=CASE WHEN b.window_start<=clock_timestamp()-($5::integer*interval '1 second') THEN clock_timestamp() ELSE b.window_start END,hits=CASE WHEN b.window_start<=clock_timestamp()-($5::integer*interval '1 second') THEN 1 ELSE b.hits+1 END WHERE b.hits<$4::integer OR b.window_start<=clock_timestamp()-($5::integer*interval '1 second') RETURNING hits",[scope,purpose,bucket(purpose,value),limit,seconds]);
  return result.rowCount===1;
 }
 async function allow(kind:"login"|"recover"|"complete",ip:string,identity="",role:"owner"|"student"="owner"){
  if(kind==="login"){
   if(!await budget("login-global","all",120,60)||!await budget("login-ip",ip,16,300)||!await budget("login-pair",JSON.stringify([ip,normalized(identity)]),8,300))return false;
   const a=resolve(role,identity);return !a||await budget("login-account",a.key,30,900);
  }
  if(kind==="recover")return await budget("recover-global","all",60,60)&&await budget("recover-ip",ip,5,900);
  return await budget("complete-global","all",100,60)&&await budget("complete-ip",ip,12,900);
 }
 async function issue(key:string,base:Credential){
  const a=accounts.get(key);if(!a)return null;
  if(!await budget("recover-account",key,2,900))return null;
  const current=await active(key,base),tag=credentialTag(key,current,secret),token=randomBytes(32).toString("base64url");
  const r=await db.query("UPDATE abdf_auth_v2.credential SET reset_digest=$1,reset_expires=clock_timestamp()+($5::integer*interval '1 second') WHERE scope_tag=$2 AND account_key=$3 AND active_tag=$4 RETURNING account_key",[digest(token),scope,key,tag,TTL]);
  return r.rowCount===1?{email:a.email,token}:null;
 }
 async function find(token:string){
  if(!tokenOK(token))return null;
  const r=await db.query<{account_key:string}>("SELECT account_key FROM abdf_auth_v2.credential WHERE scope_tag=$1 AND reset_digest=$2 AND reset_expires>clock_timestamp()",[scope,digest(token)]);
  return r.rows.length===1?accounts.get(r.rows[0].account_key)??null:null;
 }
 async function rotate<T extends Credential>(key:string,base:T,expected:T,newHash:string,token?:string):Promise<T>{
  if(!accounts.has(key)||!hashOK(newHash)||(token!==undefined&&!tokenOK(token)))throw denied();
  const current=await active(key,base),tag=credentialTag(key,current,secret);
  if(!equal(tag,credentialTag(key,expected,secret)))throw denied();
  const next={...current,passwordHash:newHash,forcePasswordChange:false},nextTag=credentialTag(key,next,secret);
  const r=await db.query("UPDATE abdf_auth_v2.credential SET rotated_hash=$1,active_tag=$2,reset_digest=NULL,reset_expires=NULL,updated_at=clock_timestamp() WHERE scope_tag=$3 AND account_key=$4 AND active_tag=$5 AND ($6::text IS NULL OR (reset_digest=$6 AND reset_expires>clock_timestamp())) RETURNING active_tag",[newHash,nextTag,scope,key,tag,token===undefined?null:digest(token)]);
  if(r.rowCount!==1||r.rows[0].active_tag!==nextTag)throw denied();
  return next;
 }
 return {resolve,active,allow,issue,find,rotate};
}
// Provisioning only; caller must have verified the original account bindings and use a
// private admin connection. Does not write a password or overwrite an existing installation.
export async function seedAuthState(pool:Pool,config:AuthStateConfig,secret:string){
 const scope=authStateScope(config,secret),client=await pool.connect();
 try{
  await client.query("BEGIN");
  const created=await client.query("INSERT INTO abdf_auth_v2.installation(singleton,scope_tag) VALUES(true,$1) ON CONFLICT(singleton) DO NOTHING RETURNING singleton",[scope]);
  const installation=await client.query<{scope_tag:string}>("SELECT scope_tag FROM abdf_auth_v2.installation WHERE singleton=true FOR UPDATE");
  if(installation.rows.length!==1||installation.rows[0].scope_tag!==scope)throw Error("Existing installation does not match");
  if(created.rowCount===1)for(const a of config.accounts){
   await client.query("INSERT INTO abdf_auth_v2.credential(scope_tag,account_key,baseline_tag,active_tag) VALUES($1,$2,$3,$3) ON CONFLICT(scope_tag,account_key) DO NOTHING",[scope,a.key,a.baselineTag]);
  }
  const rows=await client.query<{account_key:string;baseline_tag:string}>("SELECT account_key,baseline_tag FROM abdf_auth_v2.credential WHERE scope_tag=$1",[scope]);
  if(rows.rows.length!==config.accounts.length||config.accounts.some(a=>!rows.rows.some(r=>r.account_key===a.key&&r.baseline_tag===a.baselineTag)))throw Error("Existing bindings do not match");
  await client.query("COMMIT");
 }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e;}finally{client.release();}
}
