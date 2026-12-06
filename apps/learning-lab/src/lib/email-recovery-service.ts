import {isIP} from "node:net";
import {openAuthLedger,recoveryConfiguration,trustedAuthIp} from "./auth-ledger";
import {recoveryMailConfig,sendRecoveryEmail} from "./email-recovery-mail";
import {getBaseCredential,hashPassword,verifyPassword} from "./security";
import {getBaseStudentCredential} from "./pilot-student";
import {RecoveryDenied,normalized,type RecoveryAccount} from "./email-recovery-core";
import {enforcePasswordPolicy} from "./password-policy";
export const recoveryEnabled=()=>Boolean(process.env.ABDF_RECOVERY_MAIL_ENABLED==="1"&&recoveryConfiguration()&&recoveryMailConfig());
export function recoveryRequestOrigin(r:Request){
 const c=recoveryConfiguration();
 return !!c&&r.headers.get("origin")===c.origin&&(!r.headers.get("sec-fetch-site")||r.headers.get("sec-fetch-site")==="same-origin");
}
export const trustedRecoveryIp=trustedAuthIp;
async function baseCredential(a:RecoveryAccount){
 if(a.key==="owner"){
  const c=await getBaseCredential();
  const original=recoveryConfiguration()?.accounts.find(x=>x.key===a.key);
  if(!c||!original||normalized(c.username)!==original.username||(c.email&&normalized(c.email)!==original.email))return null;
  return c;
 }
 const c=await getBaseStudentCredential(a.key.slice("student-".length));
 return c&&normalized(c.username)===a.username?c:null;
}
export async function requestRecovery(role:"owner"|"student",identifier:string,ip:string){
 if(!recoveryEnabled()||!isIP(ip))return;
 const config=recoveryConfiguration(),mail=recoveryMailConfig(),ledger=await openAuthLedger();
 if(!config||!mail||!ledger||!await ledger.allow("recover",ip))return;
 const a=await ledger.resolveEffective(role,identifier);
 if(!a)return;
 const base=await baseCredential(a);if(!base)return;
 const grant=await ledger.issue(a.key,base);
 if(grant)await sendRecoveryEmail(mail,grant.email,config.origin,grant.token,role);
}
export class RecoveryRateLimited extends Error{}
export async function finishRecovery(token:string,newPassword:string,ip:string|null){
 if(!recoveryEnabled()||newPassword.length<8||newPassword.length>200)throw new RecoveryDenied("Restablecimiento no válido.");
 const ledger=await openAuthLedger();
 if(!ledger||!ip||!await ledger.allow("complete",ip))throw new RecoveryRateLimited();
 const a=await ledger.find(token);if(!a)throw new RecoveryDenied("Restablecimiento no válido o vencido.");
 const base=await baseCredential(a);if(!base)throw new RecoveryDenied("Restablecimiento no válido o vencido.");
 const current=await ledger.active(a.key,base);
 enforcePasswordPolicy(newPassword,a.username,a.email);
 if(await verifyPassword(newPassword,current.passwordHash))throw new RecoveryDenied("Usa una contraseña diferente a la anterior.");
 await ledger.rotate(a.key,base,current,await hashPassword(newPassword),token);
 return a.key==="owner"?"owner" as const:"student" as const;
}
