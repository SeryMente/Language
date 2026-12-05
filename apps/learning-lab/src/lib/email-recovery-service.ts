import {isIP} from "node:net";
import {openAuthLedger,recoveryConfiguration} from "./auth-ledger";
import {recoveryMailConfig,sendRecoveryEmail} from "./email-recovery-mail";
import {getBaseCredential,hashPassword,verifyPassword} from "./security";
import {getBaseStudentCredential} from "./pilot-student";
import {RecoveryDenied,normalized,type RecoveryAccount} from "./email-recovery-core";
export const recoveryEnabled=()=>Boolean(process.env.ABDF_RECOVERY_MAIL_ENABLED==="1"&&recoveryConfiguration()&&recoveryMailConfig());
export function recoveryRequestOrigin(r:Request){
 const c=recoveryConfiguration();
 return !!c&&r.headers.get("origin")===c.origin&&(!r.headers.get("sec-fetch-site")||r.headers.get("sec-fetch-site")==="same-origin");
}
export function trustedRecoveryIp(r:Request){
 const ip=r.headers.get("x-vercel-forwarded-for")||"";
 return process.env.VERCEL==="1"&&isIP(ip)?ip:null;
}
async function baseCredential(a:RecoveryAccount){
 if(a.key==="owner"){
  const c=await getBaseCredential();
  if(!c||normalized(c.username)!==a.username||(c.email&&normalized(c.email)!==a.email))return null;
  return c;
 }
 const c=await getBaseStudentCredential(a.key.slice("student-".length));
 return c&&normalized(c.username)===a.username?c:null;
}
export async function requestRecovery(role:"owner"|"student",identifier:string,ip:string){
 if(!recoveryEnabled()||!isIP(ip))return;
 const config=recoveryConfiguration(),mail=recoveryMailConfig(),ledger=await openAuthLedger();
 if(!config||!mail||!ledger)return;
 const a=ledger.resolve(role,identifier),base=a?await baseCredential(a):null;
 const grant=await ledger.issue(role,identifier,ip,base);
 if(grant)await sendRecoveryEmail(mail,grant.email,config.origin,grant.token);
}
export async function finishRecovery(token:string,newPassword:string){
 if(!recoveryEnabled()||newPassword.length<8||newPassword.length>200)throw new RecoveryDenied("Restablecimiento no válido.");
 const ledger=await openAuthLedger(),a=await ledger?.find(token);
 if(!a||!ledger)throw new RecoveryDenied("Restablecimiento no válido o vencido.");
 const base=await baseCredential(a);
 if(!base)throw new RecoveryDenied("Restablecimiento no válido o vencido.");
 const current=await ledger.active(a.key,base);
 if(await verifyPassword(newPassword,current.passwordHash))throw new RecoveryDenied("Usa una contraseña diferente a la anterior.");
 const nextHash=await hashPassword(newPassword);
 await ledger.rotate(a.key,base,current,nextHash,token);
 return a.key==="owner"?"owner" as const:"student" as const;
}
