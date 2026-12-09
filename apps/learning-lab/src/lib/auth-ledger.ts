import {isNetlifyRuntime,trustedIngressIp} from "./hosting";
import {makeAuthState,parseAuthStateConfig} from "./auth-state";
import {authPool} from "./auth-db";
import type {Credential} from "./email-recovery-core";
export function recoveryConfiguration(){
 if(process.env.ABDF_EMAIL_RECOVERY_CONFIG_JSON)throw Error("Legacy recovery ledger is not supported for activation");
 const c=parseAuthStateConfig(process.env.ABDF_AUTH_STATE_CONFIG_JSON);
 if(Boolean(c)!==Boolean(process.env.ABDF_AUTH_DATABASE_URL))throw Error("Incomplete auth state configuration");
 if(isNetlifyRuntime()&&!c)throw Error("Netlify requires enrolled v2 auth state");
 return c;
}
export async function openAuthLedger(){
 const config=recoveryConfiguration();if(!config)return null;
 return makeAuthState(authPool(),config,process.env.APP_SESSION_SECRET||"");
}
export function trustedAuthIp(r:Request){
 return trustedIngressIp(r.headers);
}
export async function loginAttemptAllowed(r:Request,role:"owner"|"student",identity:string){
 const ledger=await openAuthLedger();if(!ledger)return true;
 const ip=trustedAuthIp(r);return !!ip&&await ledger.allow("login",ip,identity,role);
}
export async function activeAuthCredential<T extends Credential>(key:string,base:T):Promise<T>{
 const config=recoveryConfiguration();if(!config||!config.accounts.some(a=>a.key===key)){if(isNetlifyRuntime())throw Error("Unenrolled Netlify credential");return base;}
 const ledger=await openAuthLedger();if(!ledger)throw Error("Registro de seguridad no disponible.");
 return ledger.active(key,base);
}
export async function persistAuthRotation<T extends Credential>(key:string,base:T|null,expected:T|undefined,next:T):Promise<boolean>{
 const config=recoveryConfiguration();if(!config||!config.accounts.some(a=>a.key===key)){if(isNetlifyRuntime())throw Error("Unenrolled Netlify credential");return false;}
 if(!base||!expected||next.username!==expected.username||next.forcePasswordChange!==false)throw Error("Rotación de seguridad sin precondición acreditada.");
 const ledger=await openAuthLedger();if(!ledger)throw Error("Registro de seguridad no disponible.");
 await ledger.rotate(key,base,expected,next.passwordHash);return true;
}
