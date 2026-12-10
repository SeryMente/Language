import {storedProfile,ProfileConflict,type ProfileData} from "./profile-core.ts";
import {createHash,createHmac,randomBytes,timingSafeEqual} from "node:crypto";
import type {Pool,PoolClient} from "pg";
import {credentialTag,parseRecoveryConfig,normalized,validEmail,RecoveryDenied,type Credential,type RecoveryAccount} from "./email-recovery-core.ts";
export type AuthStateConfig={version:2;origin:string;accounts:RecoveryAccount[]};
type Queryable=Pick<Pool|PoolClient,"query">;
type Row={account_key:string;baseline_tag:string;active_tag:string;rotated_hash:string|null;contact_email:string|null;contact_tag:string|null;pending_email:string|null};
type Purpose="login-global"|"login-ip"|"login-pair"|"login-account"|"recover-global"|"recover-ip"|"recover-account"|"complete-global"|"complete-ip";
const TTL=15*60;
const digest=(value:string)=>createHash("sha256").update(value).digest("hex");
const hex=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
import {validNewPasswordHash as hashOK} from "./password-hash.ts";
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
 const projection="c.account_key,c.baseline_tag,c.active_tag,c.rotated_hash,to_jsonb(c)->>'contact_email' AS contact_email,to_jsonb(c)->>'contact_tag' AS contact_tag,to_jsonb(c)->>'contact_pending_email' AS pending_email";
 const contactTag=(key:string,email:string)=>createHmac("sha256",secret).update("abdf:contact-binding:v1:").update(JSON.stringify([scope,key,email])).digest("hex");
 function effectiveEmail(r:Row){
  const a=accounts.get(r.account_key);
  if(!a||a.baselineTag!==r.baseline_tag)throw Error("Contact binding mismatch");
  if(r.contact_email===null&&r.contact_tag===null)return a.email;
  if(!validEmail(r.contact_email)||r.contact_email!==normalized(r.contact_email)||!hex(r.contact_tag)||!equal(r.contact_tag,contactTag(r.account_key,r.contact_email)))throw Error("Contact state integrity failure");
  return r.contact_email;
 }
 async function row(key:string):Promise<Row>{
  const result=await db.query<Row>("SELECT "+projection+" FROM abdf_auth_v2.credential AS c WHERE c.scope_tag=$1 AND c.account_key=$2",[scope,key]);
  if(result.rows.length!==1)throw Error("Auth state unavailable");
  return result.rows[0];
 }
 function materialize<T extends Credential>(key:string,base:T,r:Row):T{
  const a=accounts.get(key);
  if(!a||normalized(base.username)!==a.username||!hex(r.baseline_tag)||!hex(r.active_tag)||!equal(a.baselineTag,r.baseline_tag)||!equal(a.baselineTag,credentialTag(key,base,secret)))throw Error("Auth binding mismatch");
  if(r.rotated_hash!==null&&!hashOK(r.rotated_hash))throw Error("Auth state integrity failure");
  const active=r.rotated_hash===null?base:{...base,passwordHash:r.rotated_hash,forcePasswordChange:false};
  if(!equal(credentialTag(key,active,secret),r.active_tag))throw Error("Auth state integrity failure");
  const email=effectiveEmail(r);
  return r.contact_email===null?active:{...active,email};
 }
 async function active<T extends Credential>(key:string,base:T){return materialize(key,base,await row(key));}
 function resolve(role:"owner"|"student",identifier:string){
  const v=normalized(identifier);
  return config.accounts.find(a=>(role==="owner"?a.key==="owner":a.key.startsWith("student-"))&&(a.username===v||a.email===v))??null;
 }
 async function effectiveAccounts(){
  const r=await db.query<Row>("SELECT "+projection+" FROM abdf_auth_v2.credential AS c WHERE c.scope_tag=$1",[scope]);
  if(r.rows.length!==accounts.size||new Set(r.rows.map(x=>x.account_key)).size!==accounts.size)throw Error("Contact accounts unavailable");
  const result=r.rows.map(x=>({...accounts.get(x.account_key)!,email:effectiveEmail(x)}));
  if(new Set(result.map(x=>x.email)).size!==result.length)throw Error("Ambiguous contact state");
  return result;
 }
 async function resolveEffective(role:"owner"|"student",identifier:string){
  const v=normalized(identifier),rows=await effectiveAccounts();
  const found=rows.filter(a=>(role==="owner"?a.key==="owner":a.key.startsWith("student-"))&&(a.username===v||a.email===v));
  if(found.length>1)throw Error("Ambiguous login binding");
  return found[0]??null;
 }
 async function contact(key:string){return effectiveEmail(await row(key));}
 async function availableContact(key:string,email:string){
  // Immutable original usernames and verified baseline addresses remain reserved.
  if([...accounts.values()].some(a=>a.key!==key&&(a.email===email||a.username===email)))return false;
  return !(await effectiveAccounts()).some(a=>a.key!==key&&a.email===email);
 }
 async function budget(purpose:Purpose,value:string,limit:number,seconds:number){
  const result=await db.query("INSERT INTO abdf_auth_v2.budget AS b (scope_tag,purpose,bucket,window_start,hits) VALUES ($1,$2,$3,clock_timestamp(),1) ON CONFLICT(scope_tag,purpose,bucket) DO UPDATE SET window_start=CASE WHEN b.window_start<=clock_timestamp()-($5::integer*interval '1 second') THEN clock_timestamp() ELSE b.window_start END,hits=CASE WHEN b.window_start<=clock_timestamp()-($5::integer*interval '1 second') THEN 1 ELSE b.hits+1 END WHERE b.hits<$4::integer OR b.window_start<=clock_timestamp()-($5::integer*interval '1 second') RETURNING hits",[scope,purpose,bucket(purpose,value),limit,seconds]);
  return result.rowCount===1;
 }
 async function allow(kind:"login"|"recover"|"complete",ip:string,identity="",role:"owner"|"student"="owner"){
  if(kind==="login"){
   if(!await budget("login-global","all",120,60)||!await budget("login-ip",ip,16,300)||!await budget("login-pair",JSON.stringify([ip,normalized(identity)]),8,300))return false;
   const a=await resolveEffective(role,identity);return !a||await budget("login-account",a.key,30,900);
  }
  if(kind==="recover")return await budget("recover-global","all",60,60)&&await budget("recover-ip",ip,5,900);
  return await budget("complete-global","all",100,60)&&await budget("complete-ip",ip,12,900);
 }
 async function issue(key:string,base:Credential){
  const a=accounts.get(key);if(!a)return null;
  if(!await budget("recover-account",key,2,900))return null;
  const binding=await row(key),current=materialize(key,base,binding),tag=credentialTag(key,current,secret),token=randomBytes(32).toString("base64url"),email=effectiveEmail(binding);
  const r=await db.query("UPDATE abdf_auth_v2.credential AS c SET reset_digest=$1,reset_expires=clock_timestamp()+($5::integer*interval '1 second') WHERE scope_tag=$2 AND account_key=$3 AND active_tag=$4 AND (to_jsonb(c)->>'contact_tag') IS NOT DISTINCT FROM $6::text RETURNING account_key",[digest(token),scope,key,tag,TTL,binding.contact_tag]);
  return r.rowCount===1?{email,token}:null;
 }
 async function find(token:string){
  if(!tokenOK(token))return null;
  const r=await db.query<{account_key:string}>("SELECT account_key FROM abdf_auth_v2.credential WHERE scope_tag=$1 AND reset_digest=$2 AND reset_expires>clock_timestamp()",[scope,digest(token)]);
  if(r.rows.length!==1)return null;
  const a=accounts.get(r.rows[0].account_key);return a?{...a,email:await contact(a.key)}:null;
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
 async function issueContact<T extends Credential>(key:string,base:T,expected:T,address:string){
  if(!validEmail(address)||address!==normalized(address))throw denied();
  const binding=await row(key),current=materialize(key,base,binding),oldEmail=effectiveEmail(binding),tag=credentialTag(key,current,secret);
  if(!equal(tag,credentialTag(key,expected,secret))||current.forcePasswordChange||address===oldEmail||!await availableContact(key,address))throw denied();
  // Reuse the bounded per-account transactional-mail budget; no unbounded pending records.
  if(!await budget("recover-account",key,2,900))throw denied();
  const oldToken=randomBytes(32).toString("base64url"),newToken=randomBytes(32).toString("base64url");
  const r=await db.query("UPDATE abdf_auth_v2.credential SET contact_pending_email=$1,contact_pending_old_digest=$2,contact_pending_new_digest=$3,contact_pending_expires=clock_timestamp()+($4::integer*interval '1 second'),contact_pending_active_tag=$5 WHERE scope_tag=$6 AND account_key=$7 AND active_tag=$5 AND contact_tag IS NOT DISTINCT FROM $8::text RETURNING account_key",[address,digest(oldToken),digest(newToken),TTL,tag,scope,key,binding.contact_tag]);
  if(r.rowCount!==1)throw denied();
  return{oldEmail,newEmail:address,oldToken,newToken};
 }
 async function confirmContact<T extends Credential>(key:string,base:T,expected:T,oldToken:string,newToken:string,newHash:string){
  if(!tokenOK(oldToken)||!tokenOK(newToken)||oldToken===newToken||!hashOK(newHash))throw denied();
  const binding=await row(key),current=materialize(key,base,binding),tag=credentialTag(key,current,secret),address=binding.pending_email;
  if(!validEmail(address)||address!==normalized(address)||!equal(tag,credentialTag(key,expected,secret))||current.forcePasswordChange||!await availableContact(key,address))throw denied();
  const next={...current,passwordHash:newHash,forcePasswordChange:false,email:address},nextTag=credentialTag(key,next,secret);
  // Atomic single-use proof of both mailboxes. Rehashing the same confirmed password revokes old sessions
  // and invalidates every password reset challenge issued before this contact change.
  const r=await db.query("UPDATE abdf_auth_v2.credential SET contact_email=$1,contact_tag=$2,contact_pending_email=NULL,contact_pending_old_digest=NULL,contact_pending_new_digest=NULL,contact_pending_expires=NULL,contact_pending_active_tag=NULL,rotated_hash=$3,active_tag=$4,reset_digest=NULL,reset_expires=NULL,updated_at=clock_timestamp() WHERE scope_tag=$5 AND account_key=$6 AND active_tag=$7 AND contact_pending_active_tag=$7 AND contact_pending_email=$1 AND contact_pending_old_digest=$8 AND contact_pending_new_digest=$9 AND contact_pending_expires>clock_timestamp() RETURNING active_tag,contact_email",[address,contactTag(key,address),newHash,nextTag,scope,key,tag,digest(oldToken),digest(newToken)]);
  if(r.rowCount!==1||r.rows[0].active_tag!==nextTag||r.rows[0].contact_email!==address)throw denied();
  return next;
 }

 type ProfileRow=Row&{profile_data:unknown;profile_revision:number;profile_tag:string|null};
 const profileTag=(key:string,revision:number,data:ProfileData)=>createHmac("sha256",secret).update("abdf:profile-binding:v1:").update(JSON.stringify([scope,key,revision,data])).digest("hex");
 async function profileBinding<T extends Credential>(key:string,base:T,expected:T){
  const result=await db.query<ProfileRow>("SELECT "+projection+",c.profile_data,c.profile_revision,c.profile_tag FROM abdf_auth_v2.credential AS c WHERE c.scope_tag=$1 AND c.account_key=$2",[scope,key]);
  if(result.rows.length!==1)throw denied();
  const binding=result.rows[0],current=materialize(key,base,binding),revision=binding.profile_revision;
  if(current.forcePasswordChange||!equal(credentialTag(key,current,secret),credentialTag(key,expected,secret))||!Number.isInteger(revision)||revision<0)throw denied();
  const data=revision===0?{name:"",phone:"",photo:null}:storedProfile(binding.profile_data);
  if(revision===0?(binding.profile_data!==null||binding.profile_tag!==null):(!hex(binding.profile_tag)||!equal(profileTag(key,revision,data),binding.profile_tag)))throw Error("Profile binding mismatch");
  return{binding,current,data,view:{enabled:true,username:current.username,email:effectiveEmail(binding),revision,...data}};
 }
 async function readProfile<T extends Credential>(key:string,base:T,expected:T){
  return(await profileBinding(key,base,expected)).view;
 }
 async function writeProfile<T extends Credential>(key:string,base:T,expected:T,revision:number,value:ProfileData){
  const prior=await profileBinding(key,base,expected),data=storedProfile(value);
  if(revision!==prior.view.revision||revision>=2147483647)throw new ProfileConflict("Perfil actualizado en otra sesión.");
  const next=revision+1,tag=profileTag(key,next,data);
  // Compare-and-swap on the exact authenticated account, credentials, contact
  // binding and prior profile revision. No update can target another account.
  const r=await db.query("UPDATE abdf_auth_v2.credential AS c SET profile_data=$1::jsonb,profile_revision=$2,profile_tag=$3 WHERE scope_tag=$4 AND account_key=$5 AND active_tag=$6 AND (to_jsonb(c)->>'contact_tag') IS NOT DISTINCT FROM $7::text AND profile_revision=$8 AND profile_tag IS NOT DISTINCT FROM $9::text RETURNING profile_revision",[JSON.stringify(data),next,tag,scope,key,prior.binding.active_tag,prior.binding.contact_tag,revision,prior.binding.profile_tag]);
  if(r.rowCount!==1||r.rows[0].profile_revision!==next)throw new ProfileConflict("Perfil actualizado en otra sesión.");
  const recovered=await profileBinding(key,base,expected);
  if(recovered.view.revision!==next||!equal(profileTag(key,next,recovered.data),tag))throw new ProfileConflict("No se pudo confirmar la versión guardada.");
  return recovered.view;
 }
 return {resolve,resolveEffective,contact,active,allow,issue,find,rotate,issueContact,confirmContact,readProfile,writeProfile};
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
