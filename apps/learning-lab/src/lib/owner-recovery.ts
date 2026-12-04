import {getCredential,hashPassword,saveCredential,verifyPassword,type OwnerCredential} from "./security";
import {privateRoot,pilotDriveConfigured,claimOwnerRecovery} from "./pilot-drive";
import {parseRecoveryGrant,matchesRecoveryCode,recoveryBound,recoveryGrantDigest,type RecoveryGrant} from "./owner-recovery-core";
const secret=()=>process.env.APP_SESSION_SECRET||"";
const config=()=>parseRecoveryGrant(process.env.ABDF_OWNER_RECOVERY_JSON);
const unchanged=(a:OwnerCredential,b:OwnerCredential|null)=>!!b&&a.username===b.username&&a.email===b.email&&a.passwordHash===b.passwordHash&&a.forcePasswordChange===b.forcePasswordChange;
export class RecoveryDenied extends Error{}
const denied=()=>new RecoveryDenied("Código de recuperación inválido, vencido o ya utilizado. Solicita una nueva autorización al administrador.");
function stillActive(grant:RecoveryGrant){
 const active=config();return active&&recoveryGrantDigest(active)===recoveryGrantDigest(grant);
}
// Ordinary password changes and recovery compete for the same slot while
// the grant is bound to this credential. No parallel write under this grant.
export async function guardOwnerPasswordChange(c:OwnerCredential){
 const grant=config();if(!grant)return;
 const root=await privateRoot();if(!recoveryBound(grant,c,root,secret()))return;
 if(!stillActive(grant)||!await claimOwnerRecovery(root,grant.slotId,recoveryGrantDigest(grant),"change"))throw denied();
 if(!unchanged(c,await getCredential()))throw denied();
}
export async function recoverOwner(code:string,newPassword:string){
 const grant=config();
 if(!grant||!matchesRecoveryCode(grant,code)||!pilotDriveConfigured())throw denied();
 const root=await privateRoot(),c=await getCredential();
 if(!c||!recoveryBound(grant,c,root,secret()))throw denied();
 if(newPassword.length<14||newPassword.length>200||await verifyPassword(newPassword,c.passwordHash))throw new RecoveryDenied("Elige una contraseña nueva, distinta, de entre 14 y 200 caracteres.");
 const next={...c,passwordHash:await hashPassword(newPassword),forcePasswordChange:false};
 if(!stillActive(grant)||!unchanged(c,await getCredential()))throw denied();
 if(!await claimOwnerRecovery(root,grant.slotId,recoveryGrantDigest(grant),"recover"))throw denied();
 // The authorization is consumed even if storage fails afterward. Never
 // return a session or allow another attempt with that same code.
 if(!stillActive(grant)||!unchanged(c,await getCredential()))throw denied();
 await saveCredential(next);
 if(!unchanged(next,await getCredential()))throw new Error("Nueva credencial no acreditada.");
}
