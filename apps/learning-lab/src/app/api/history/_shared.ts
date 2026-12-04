import {currentUser,isOwner} from "@/lib/security";
import {configuredStudentId,practiceStudent} from "@/lib/pilot-student";
import {ExchangeInvalid,ExchangeConflict} from "@/lib/pilot-drive";
export const privateHeaders={"Cache-Control":"private, no-store"};
export async function historyActor(){
 const [owner,student]=await Promise.all([currentUser(),practiceStudent()]);
 if(isOwner(owner)&&student)return null;
 if(isOwner(owner)){const id=configuredStudentId();return id?{role:"owner" as const,id}:null;}
 return student?{role:"student" as const,id:student.studentId}:null;
}
export function historyError(e:unknown){return Response.json({error:e instanceof ExchangeInvalid||e instanceof ExchangeConflict?e.message:"No se confirmó la operación histórica. Conserva los originales."},{status:e instanceof ExchangeInvalid?400:e instanceof ExchangeConflict?409:503,headers:privateHeaders});}
export function denied(){return Response.json({error:"Acceso no autorizado."},{status:401,headers:privateHeaders});}
export async function bodyJSON(r:Request){const n=Number(r.headers.get("content-length")||0);if(n>16384)throw new ExchangeInvalid("Solicitud demasiado grande.");const b=await r.text();if(Buffer.byteLength(b)>16384)throw new ExchangeInvalid("Solicitud demasiado grande.");try{return JSON.parse(b);}catch{throw new ExchangeInvalid("Solicitud inválida.");}}
