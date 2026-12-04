import {makeRecoveryJournal,parseRecoveryConfig,type Credential} from "./email-recovery-core";
import {recoveryJournalStore} from "./pilot-drive";
export const recoveryConfiguration=()=>parseRecoveryConfig(process.env.ABDF_EMAIL_RECOVERY_CONFIG_JSON);
export async function openAuthLedger(){
 const config=recoveryConfiguration();if(!config)return null;
 return makeRecoveryJournal(config,process.env.APP_SESSION_SECRET||"",await recoveryJournalStore());
}
export async function activeAuthCredential<T extends Credential>(key:string,base:T):Promise<T>{
 const config=recoveryConfiguration();if(!config||!config.accounts.some(a=>a.key===key))return base;
 const ledger=await openAuthLedger();if(!ledger)throw Error("Registro de seguridad no disponible.");
 return ledger.active(key,base);
}
export async function persistAuthRotation<T extends Credential>(key:string,base:T|null,expected:T|undefined,next:T):Promise<boolean>{
 const config=recoveryConfiguration();if(!config||!config.accounts.some(a=>a.key===key))return false;
 if(!base||!expected||next.username!==expected.username||next.forcePasswordChange!==false)throw Error("Rotación de seguridad sin precondición acreditada.");
 const ledger=await openAuthLedger();if(!ledger)throw Error("Registro de seguridad no disponible.");
 await ledger.rotate(key,base,expected,next.passwordHash);return true;
}
