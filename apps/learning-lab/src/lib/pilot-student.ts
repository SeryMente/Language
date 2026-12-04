import {cookies} from "next/headers";
import {createStudentSession,verifyStudentSession,studentMayAccess,type StudentCredential} from "./student-auth-core";
import {pilotDriveConfigured,readPilotCredential,writePilotCredential} from "./pilot-drive";
const COOKIE="abdf_student_session";
const hashOK=(v:unknown):v is string=>typeof v==="string"&&/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/i.test(v);
export function configuredStudentId(){const v=process.env.ABDF_STUDENT_ID||"";return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)?v:null;}
function validate(c:unknown):StudentCredential{
 const v=c as StudentCredential;const id=configuredStudentId();
 if(!v||v.role!=="student"||!id||v.studentId!==id||typeof v.username!=="string"||v.username.length<2||v.username.length>254||!hashOK(v.passwordHash)||typeof v.forcePasswordChange!=="boolean")throw new Error("Credencial estudiantil inválida.");
 const owner=(process.env.AUTH_USERNAME||"").trim().toLowerCase(),ownerEmail=(process.env.AUTH_EMAIL||"").trim().toLowerCase();
 if(v.username.trim().toLowerCase()===owner||v.username.trim().toLowerCase()===ownerEmail)throw new Error("Las identidades del docente y del estudiante deben ser distintas.");
 return v;
}
export async function getStudentCredential():Promise<StudentCredential|null>{
 const id=configuredStudentId();if(!id)return null;
 if(pilotDriveConfigured()){
  const stored=await readPilotCredential("student");if(stored!==null)return validate(stored);
 }
 const username=(process.env.ABDF_STUDENT_USERNAME||"").trim().toLowerCase();
 const passwordHash=process.env.ABDF_STUDENT_PASSWORD_HASH||"";
 if(!username||!passwordHash)return null;
 return validate({role:"student",username,studentId:id,passwordHash,forcePasswordChange:process.env.ABDF_STUDENT_FORCE_PASSWORD_CHANGE!=="0"});
}
export async function saveStudentCredential(c:StudentCredential){await writePilotCredential("student",validate(c));}
export const studentCookie=()=>COOKIE;
export const studentCookieOptions={httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax" as const,path:"/",maxAge:43200};
export function signStudent(c:StudentCredential){return createStudentSession(c,process.env.APP_SESSION_SECRET||"");}
export async function currentStudent(){
 try{const token=(await cookies()).get(COOKIE)?.value;if(!token)return null;const c=await getStudentCredential();return c?verifyStudentSession(token,c,process.env.APP_SESSION_SECRET||""):null;}catch{return null;}
}
export async function practiceStudent(){const s=await currentStudent();return s&&studentMayAccess(s,s.studentId)?s:null;}
export function sameOrigin(request:Request){
 const origin=request.headers.get("origin");if(!origin)return true;
 try{return new URL(origin).host===new URL(request.url).host||new URL(origin).host===request.headers.get("host");}catch{return false;}
}