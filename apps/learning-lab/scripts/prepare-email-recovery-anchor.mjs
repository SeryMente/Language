// Infrastructure bootstrap only: reserves an unused Drive slot and calculates
// credential binding tags. Does not generate a password reset token, send mail,
// change a credential, activate the ledger, or write a pedagogical record.
import {readPilotCredential,recoveryJournalStore,privateRoot} from "../src/lib/pilot-drive.ts";
import {credentialTag,normalized,validEmail} from "../src/lib/email-recovery-core.ts";
const fail=()=>{throw Error("Recovery bootstrap precondition not met");};
try{
 if(process.env.VERCEL!=="1"||process.env.ABDF_RECOVERY_BOOTSTRAP_ONESHOT!=="20261204-abdf-email-v1"||process.env.ABDF_EMAIL_RECOVERY_CONFIG_JSON)fail();
 const root=await privateRoot(),studentId=process.env.ABDF_STUDENT_ID||"",secret=process.env.APP_SESSION_SECRET||"";
 if(!/^[a-f0-9-]{36}$/i.test(studentId)||secret.length<32)fail();
 const bindings=JSON.parse(process.env.ABDF_RECOVERY_BOOTSTRAP_BINDINGS_JSON||"null");
 if(!Array.isArray(bindings)||bindings.length!==2||new Set(bindings.map(b=>b.key)).size!==2||!bindings.some(b=>b.key==="owner")||!bindings.some(b=>b.key==="student-"+studentId))fail();
 const tags=[];
 for(let i=0;i<bindings.length;i++){
  const b=bindings[i];if(!b||Object.keys(b).sort().join(",")!=="email,key,username"||typeof b.username!=="string"||normalized(b.username)!==b.username||!validEmail(b.email)||normalized(b.email)!==b.email)fail();
  const owner=b.key==="owner";
  const stored=await readPilotCredential(owner?"owner":"student");
  const base=stored??(owner?{username:normalized(process.env.AUTH_USERNAME||""),email:normalized(process.env.AUTH_EMAIL||""),passwordHash:process.env.AUTH_PASSWORD_HASH||"",forcePasswordChange:process.env.AUTH_FORCE_PASSWORD_CHANGE!=="0"}:{role:"student",studentId,username:normalized(process.env.ABDF_STUDENT_USERNAME||""),passwordHash:process.env.ABDF_STUDENT_PASSWORD_HASH||"",forcePasswordChange:process.env.ABDF_STUDENT_FORCE_PASSWORD_CHANGE!=="0"});
  if(normalized(base.username)!==b.username||(owner&&base.email&&normalized(base.email)!==b.email)||(!owner&&(base.role!=="student"||base.studentId!==studentId)))fail();
  tags.push({bindingIndex:i,baselineTag:credentialTag(b.key,base,secret)});
 }
 const store=await recoveryJournalStore(),firstSlot=await store.reserve();
 if(firstSlot===root||await store.read(firstSlot)!==null)fail();
 console.log(JSON.stringify({status:"PASS_RECOVERY_ANCHOR_RESERVED",version:1,firstSlot,tags,credentialsChanged:false,mailSent:false,activated:false}));
}catch{console.error("RECOVERY_BOOTSTRAP_DENIED_OR_UNVERIFIED");process.exitCode=1;}
