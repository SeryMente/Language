import {openAuthLedger,recoveryConfiguration,trustedAuthIp} from "./auth-ledger";
import {recoveryMailConfig,sendContactProof} from "./email-recovery-mail";
import {recoveryRequestOrigin} from "./email-recovery-service";
import {currentUser,isOwner,getBaseCredential,hashPassword,verifyPassword} from "./security";
import {currentStudent,getBaseStudentCredential,pilotActorMatches} from "./pilot-student";
import {ownerSessionMatchesCredential} from "./auth-core";
import {studentSessionMatchesCredential} from "./student-auth-core";
import {validEmail,normalized,RecoveryDenied} from "./email-recovery-core";
export const contactEnabled=()=>process.env.ABDF_CONTACT_CHANGE_ENABLED==="1"&&Boolean(recoveryConfiguration()&&recoveryMailConfig());
const denied=()=>new RecoveryDenied("No se confirmó el cambio de correo. Comprueba las pruebas y la contraseña.");
async function session(){
 const [owner,student]=await Promise.all([currentUser(),currentStudent()]);
 if(owner&&student)return null;
 if(isOwner(owner))return{role:"owner" as const,key:"owner",session:owner};
 if(student&&!student.forcePasswordChange)return{role:"student" as const,key:"student-"+student.studentId,session:student};
 return null;
}
export async function contactStatus(request?:Request){
 const s=await session();if(!s)return null;
 if(request&&!pilotActorMatches(request,s.role,s.role==="student"?s.session.studentId:""))throw denied();
 const ledger=await openAuthLedger(),config=recoveryConfiguration();
 const bound=Boolean(ledger&&config?.accounts.some(a=>a.key===s.key));
 return{enabled:bound&&contactEnabled(),email:bound?await ledger!.contact(s.key):null};
}
export async function changeVerifiedContact(request:Request,value:unknown){
 if(!contactEnabled()||!recoveryRequestOrigin(request))throw denied();
 const s=await session(),ledger=await openAuthLedger(),config=recoveryConfiguration(),mail=recoveryMailConfig(),ip=trustedAuthIp(request);
 if(!s||!pilotActorMatches(request,s.role,s.role==="student"?s.session.studentId:"")||!ledger||!config?.accounts.some(a=>a.key===s.key)||!mail||!ip)throw denied();
 if(!value||typeof value!=="object")throw denied();
 const p=value as Record<string,unknown>;
 if(typeof p.password!=="string"||p.password.length<1||p.password.length>200||p.action!=="request"&&p.action!=="confirm")throw denied();
 if(!await ledger.allow("login",ip,s.session.username,s.role))throw denied();
 const secret=process.env.APP_SESSION_SECRET||"";
 // Use the role-specific current session, its credential tag and a fresh password check.
 async function execute<T extends Awaited<ReturnType<typeof getBaseCredential>>|Awaited<ReturnType<typeof getBaseStudentCredential>>>(base:T,current:NonNullable<T>){
  if(!base||!await verifyPassword(p.password as string,current.passwordHash))throw denied();
  if(p.action==="request"){
   if(typeof p.newEmail!=="string"||!validEmail(normalized(p.newEmail))||p.confirm!==true)throw denied();
   const proof=await ledger!.issueContact(s!.key,base,current,normalized(p.newEmail));
   await sendContactProof(mail!,proof.oldEmail,proof.oldToken,"old");
   await sendContactProof(mail!,proof.newEmail,proof.newToken,"new");
   return{status:"proofs-requested" as const};
  }
  if(typeof p.oldCode!=="string"||typeof p.newCode!=="string"||p.confirm!==true||!await ledger!.allow("complete",ip!))throw denied();
  await ledger!.confirmContact(s!.key,base,current,p.oldCode.trim(),p.newCode.trim(),await hashPassword(p.password as string));
  return{status:"changed" as const};
 }
 if(s.role==="owner"){
  const base=await getBaseCredential();if(!base)throw denied();
  const current=await ledger.active(s.key,base);
  if(!ownerSessionMatchesCredential(s.session,current,secret))throw denied();
  return execute(base,current);
 }
 const base=await getBaseStudentCredential(s.session.studentId);if(!base)throw denied();
 const current=await ledger.active(s.key,base);
 if(!studentSessionMatchesCredential(s.session,current,secret))throw denied();
 return execute(base,current);
}
