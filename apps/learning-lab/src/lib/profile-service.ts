import {openAuthLedger,recoveryConfiguration} from "./auth-ledger";
import {recoveryRequestOrigin} from "./email-recovery-service";
import {currentUser,isOwner,getBaseCredential} from "./security";
import {currentStudent,getBaseStudentCredential} from "./pilot-student";
import {ownerSessionMatchesCredential} from "./auth-core";
import {studentSessionMatchesCredential} from "./student-auth-core";
import {RecoveryDenied} from "./email-recovery-core";
import {profileEdit,normalizeProfilePhoto,ProfileConflict,type ProfileView} from "./profile-core";
const denied=()=>new RecoveryDenied("Acceso al perfil no autorizado.");
const disabled=(username:string,email:string|null):ProfileView=>({enabled:false,username,email,revision:0,name:"",phone:"",photo:null});
export async function accountProfile(request:Request,write=false,value?:unknown):Promise<ProfileView|null>{
 const [owner,student]=await Promise.all([currentUser(),currentStudent()]);
 if(owner&&student)return null;
 const config=recoveryConfiguration(),ledger=await openAuthLedger(),secret=process.env.APP_SESSION_SECRET||"";
 const enabled=process.env.ABDF_PROFILE_ENABLED==="1";
 if(write&&(!enabled||!recoveryRequestOrigin(request)))throw denied();
 const edit=write?profileEdit(value):null;
 async function execute<T extends NonNullable<Awaited<ReturnType<typeof getBaseCredential>>|Awaited<ReturnType<typeof getBaseStudentCredential>>>>(key:string,base:T,current:T){
  if(!ledger||!config?.accounts.some(x=>x.key===key)||!enabled){if(write)throw denied();return disabled(current.username,ledger&&config?.accounts.some(x=>x.key===key)?await ledger.contact(key):null);}
  const stored=await ledger.readProfile(key,base,current);
  if(!edit)return stored;
  if(edit.revision!==stored.revision)throw new ProfileConflict("Perfil actualizado en otra sesión.");
  const photo=edit.photoAction==="keep"?stored.photo:edit.photoAction==="remove"?null:await normalizeProfilePhoto(edit.photo!);
  return ledger.writeProfile(key,base,current,edit.revision,{name:edit.name,phone:edit.phone,photo});
 }
 if(isOwner(owner)){
  if(request.headers.get("x-abdf-expected-actor")!=="owner")throw denied();
  const base=await getBaseCredential();if(!base)throw denied();
  const current=ledger&&config?.accounts.some(x=>x.key==="owner")?await ledger.active("owner",base):base;
  if(!ownerSessionMatchesCredential(owner,current,secret))throw denied();
  return execute("owner",base,current);
 }
 if(student&&!student.forcePasswordChange){
  if(request.headers.get("x-abdf-expected-actor")!=="student:"+student.studentId)throw denied();
  const base=await getBaseStudentCredential(student.studentId);if(!base)throw denied();const key="student-"+student.studentId;
  const current=ledger&&config?.accounts.some(x=>x.key===key)?await ledger.active(key,base):base;
  if(!studentSessionMatchesCredential(student,current,secret))throw denied();
  return execute(key,base,current);
 }
 return null;
}
