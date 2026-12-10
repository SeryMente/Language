import {cookies} from "next/headers";
import {createStudentSession,verifyStudentSession,studentMayAccess,type StudentCredential} from "./student-auth-core";
import {pilotDriveConfigured,readPilotCredential,writePilotCredential} from "./pilot-drive";
import {activeAuthCredential,persistAuthRotation,openAuthLedger} from "./auth-ledger";
const COOKIE="abdf_student_session";
import {validPasswordHash as hashOK} from "./password-hash";
const uuidOK=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export function configuredStudentId(){const v=process.env.ABDF_STUDENT_ID||"";return uuidOK(v)?v:null;}
type Assignment={id:string;username:string;name:string;legacy:boolean;teacherAssigned:boolean;bootstrapHash?:string};
const normalized=(v:string)=>v.trim().toLowerCase();
const ownerNames=()=>[process.env.AUTH_USERNAME||"",process.env.AUTH_EMAIL||""].map(normalized).filter(Boolean);
function assignments():Assignment[]{
 const primary=configuredStudentId(),rows:Assignment[]=[];
 if(primary)rows.push({id:primary,username:normalized(process.env.ABDF_STUDENT_USERNAME||""),name:(process.env.ABDF_STUDENT_DISPLAY_NAME||process.env.ABDF_STUDENT_USERNAME||"Estudiante asignado").trim(),legacy:true,teacherAssigned:true});
 const raw=process.env.ABDF_ADDITIONAL_STUDENTS_JSON;
 if(raw){const data:unknown=JSON.parse(raw);if(!Array.isArray(data)||data.length>30)throw new Error("Registro de asignaciones inválido.");
 for(const a of data){
  if(!a||!uuidOK(a.id)||typeof a.username!=="string"||normalized(a.username).length<2||normalized(a.username).length>254||typeof a.name!=="string"||a.name.trim().length<2||a.name.trim().length>120||!hashOK(a.passwordHash)||typeof a.teacherAssigned!=="boolean")throw new Error("Asignación adicional inválida.");
  rows.push({id:a.id.toLowerCase(),username:normalized(a.username),name:a.name.trim(),legacy:false,teacherAssigned:a.teacherAssigned,bootstrapHash:a.passwordHash});
 }}
 if(new Set(rows.map(a=>a.id.toLowerCase())).size!==rows.length||new Set(rows.map(a=>a.username)).size!==rows.length||rows.some(a=>ownerNames().includes(a.username)))throw new Error("Asignaciones duplicadas o identidades no separadas.");
 return rows;
}
export function assignedStudents(){return assignments().filter(a=>a.teacherAssigned).map(({id,name})=>({id,name}));}
export function isAssignedStudent(id:string){return assignments().some(a=>a.id===id&&a.teacherAssigned);}
function credentialKey(a:Assignment):"student"|`student-${string}`{return a.legacy?"student":`student-${a.id}`;}
function validate(c:unknown,a:Assignment):StudentCredential{
 const v=c as StudentCredential;
 if(!v||v.role!=="student"||v.studentId!==a.id||typeof v.username!=="string"||v.username.length<2||v.username.length>254||!hashOK(v.passwordHash)||typeof v.forcePasswordChange!=="boolean"||(!a.legacy&&normalized(v.username)!==a.username)||ownerNames().includes(normalized(v.username)))throw new Error("Credencial estudiantil inválida.");
 return v;
}
export async function getBaseStudentCredential(studentId=configuredStudentId()):Promise<StudentCredential|null>{
 const a=assignments().find(a=>a.id===studentId);if(!a)return null;
 if(pilotDriveConfigured()){
  const stored=await readPilotCredential(credentialKey(a));if(stored!==null)return validate(stored,a);
 }
 const passwordHash=a.legacy?process.env.ABDF_STUDENT_PASSWORD_HASH||"":a.bootstrapHash||"";
 if(!a.username||!passwordHash)return null;
 return validate({role:"student",username:a.username,studentId:a.id,passwordHash,forcePasswordChange:a.legacy?process.env.ABDF_STUDENT_FORCE_PASSWORD_CHANGE!=="0":true},a);
}
export async function getStudentCredential(studentId=configuredStudentId()):Promise<StudentCredential|null>{const c=await getBaseStudentCredential(studentId);return c?activeAuthCredential("student-"+c.studentId,c):null;}
export async function getStudentCredentialForLogin(username:string){
 const ledger=await openAuthLedger(),binding=ledger?await ledger.resolveEffective("student",username):null;
 if(binding){const c=await getStudentCredential(binding.key.slice("student-".length));return c?{...c,email:binding.email}:null;}
 const candidates=assignments(),named=candidates.find(a=>a.username===normalized(username)&&!a.legacy);
 if(named)return getStudentCredential(named.id);
 // Preserve the existing pilot credential (including previously persisted username).
 return getStudentCredential();
}
export async function saveStudentCredential(c:StudentCredential,expected?:StudentCredential){if(await persistAuthRotation("student-"+c.studentId,await getBaseStudentCredential(c.studentId),expected,c))return;const a=assignments().find(a=>a.id===c.studentId);if(!a)throw new Error("Asignación inválida.");await writePilotCredential(credentialKey(a),validate(c,a));}
export const studentCookie=()=>COOKIE;
export const studentCookieOptions={httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax" as const,path:"/",maxAge:43200};
export function signStudent(c:StudentCredential){return createStudentSession(c,process.env.APP_SESSION_SECRET||"");}
export async function currentStudent(){
 try{const token=(await cookies()).get(COOKIE)?.value;if(!token||token.length>4096)return null;
 // Untrusted selector only; authorization follows full signature, credential tag and assignment checks.
 const hint=JSON.parse(Buffer.from(token.split(".")[0],"base64url").toString("utf8"));
 if(!uuidOK(hint.studentId))return null;
 const c=await getStudentCredential(hint.studentId);return c?verifyStudentSession(token,c,process.env.APP_SESSION_SECRET||""):null;
 }catch{return null;}
}
export async function practiceStudent(){const s=await currentStudent();return s&&studentMayAccess(s,s.studentId)?s:null;}
export function sameOrigin(request:Request){
 const origin=request.headers.get("origin");if(!origin)return true;
 try{return new URL(origin).host===new URL(request.url).host||new URL(origin).host===request.headers.get("host");}catch{return false;}
}

// Optional compatibility guard: bind a browser's intended actor to the already
// authenticated server actor. The header grants no access and cannot select a learner.
export function pilotActorMatches(request:Request,role:"owner"|"student",studentId:string){
 const expected=request.headers.get("x-abdf-expected-actor");
 return expected===null||expected===(role==="owner"?"owner":"student:"+studentId);
}
