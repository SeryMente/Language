import {createHmac} from "node:crypto";
export type Credential={username:string;passwordHash:string;forcePasswordChange:boolean};
export type RecoveryAccount={key:string;username:string;email:string;baselineTag:string};
export type RecoveryConfig={version:1;firstSlot:string;origin:string;accounts:RecoveryAccount[]};
const hex=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const slot=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9_-]{5,200}$/.test(v);
const passwordHash=(v:unknown):v is string=>typeof v==="string"&&/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/i.test(v);
export const normalized=(s:string)=>s.trim().toLowerCase();
const accountKey=(s:string)=>s==="owner"||/^student-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
export const validEmail=(v:unknown):v is string=>typeof v==="string"&&v.length<=254&&/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,63}$/.test(v);
const mac=(secret:string,label:string,v:unknown)=>{if(secret.length<32)throw Error("Configuración de seguridad inválida.");return createHmac("sha256",secret).update("abdf:email-recovery:v1:"+label+":").update(JSON.stringify(v)).digest("hex");};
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
export class RecoveryDenied extends Error{}
