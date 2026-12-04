import {createHash,createHmac,timingSafeEqual} from "node:crypto";
import type {OwnerCredential} from "./auth-core";
export type RecoveryGrant={version:1;tokenSha256:string;credentialTag:string;slotId:string;issuedAt:number;expiresAt:number};
const hex=(x:unknown):x is string=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const idOK=(x:unknown):x is string=>typeof x==="string"&&/^[A-Za-z0-9_-]{5,200}$/.test(x);
const equal=(a:string,b:string)=>a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export const sha256=(s:string)=>createHash("sha256").update(s).digest("hex");
export function recoveryBinding(c:OwnerCredential,root:string,secret:string){
 if(secret.length<32||!idOK(root)||!c.username||!/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/i.test(c.passwordHash)||typeof c.email!=="string"||typeof c.forcePasswordChange!=="boolean")throw new Error("Configuración de recuperación inválida.");
 return createHmac("sha256",secret).update("abdf:owner-recovery:credential:v1:").update(JSON.stringify([root,c.username.toLowerCase(),c.email.toLowerCase(),c.passwordHash,c.forcePasswordChange])).digest("hex");
}
export function createRecoveryGrant(tokenSha256:string,c:OwnerCredential,root:string,slotId:string,secret:string,now=Math.floor(Date.now()/1000)):RecoveryGrant{
 if(!hex(tokenSha256)||!idOK(slotId)||slotId===root||!Number.isSafeInteger(now)||now<=0)throw new Error("Reserva inválida.");
 return{version:1,tokenSha256,credentialTag:recoveryBinding(c,root,secret),slotId,issuedAt:now,expiresAt:now+3600};
}
export function parseRecoveryGrant(raw:string|undefined,now=Math.floor(Date.now()/1000)):RecoveryGrant|null{
 try{if(!raw||raw.length>1500||!Number.isSafeInteger(now))return null;
 const v=JSON.parse(raw) as RecoveryGrant;
 if(!v||Object.keys(v).sort().join(",")!=="credentialTag,expiresAt,issuedAt,slotId,tokenSha256,version"||v.version!==1||!hex(v.tokenSha256)||!hex(v.credentialTag)||!idOK(v.slotId)||!Number.isSafeInteger(v.issuedAt)||!Number.isSafeInteger(v.expiresAt)||v.issuedAt<=0||v.issuedAt>now||v.expiresAt<=now||v.expiresAt<=v.issuedAt||v.expiresAt-v.issuedAt>3600)return null;
 return v;
 }catch{return null;}
}
export function matchesRecoveryCode(grant:RecoveryGrant,code:string){
 if(!/^[A-Za-z0-9_-]{43}$/.test(code)||Buffer.from(code,"base64url").length!==32||Buffer.from(code,"base64url").toString("base64url")!==code)return false;
 return equal(grant.tokenSha256,sha256(code));
}
export function recoveryBound(grant:RecoveryGrant,c:OwnerCredential,root:string,secret:string){
 return grant.slotId!==root&&equal(grant.credentialTag,recoveryBinding(c,root,secret));
}
export const recoveryGrantDigest=(grant:RecoveryGrant)=>sha256(JSON.stringify([grant.version,grant.tokenSha256,grant.credentialTag,grant.slotId,grant.issuedAt,grant.expiresAt]));
