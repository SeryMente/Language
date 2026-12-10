import {currentUser,isOwner} from "@/lib/security";
import {configuredStudentId,practiceStudent,sameOrigin,pilotActorMatches} from "@/lib/pilot-student";
import {appendGoal,pedagogyView,ExchangeInvalid,ExchangeConflict} from "@/lib/pilot-drive";
const headers={"Cache-Control":"private, no-store"};
const scopeMatches=(r:Request,id:string)=>{const expected=r.headers.get("x-abdf-expected-student");return expected===null||expected===id;};
async function actor(){
 const [owner,student]=await Promise.all([currentUser(),practiceStudent()]);
 if(isOwner(owner)&&student)return null;
 if(isOwner(owner)){const id=configuredStudentId();return id?{role:"owner" as const,id}:null;}
 return student?{role:"student" as const,id:student.studentId}:null;
}
export async function GET(r:Request){try{const a=await actor();if(!a)return Response.json({error:"Acceso no autorizado."},{status:401,headers});if(!pilotActorMatches(r,a.role,a.id)||!scopeMatches(r,a.id))return Response.json({error:"La sesión activa no corresponde al expediente abierto."},{status:409,headers});const v=await pedagogyView(a.id);return Response.json({role:a.role,studentId:a.id,state:v.goals,writeMode:v.writeMode},{headers});}catch{return Response.json({error:"No se confirmó el historial de objetivos."},{status:503,headers});}}
export async function POST(r:Request){
 if(!sameOrigin(r))return Response.json({error:"Origen no autorizado."},{status:403,headers});
 try{
  const a=await actor();if(!a)return Response.json({error:"Acceso no autorizado."},{status:401,headers});
  if(!pilotActorMatches(r,a.role,a.id)||!scopeMatches(r,a.id))return Response.json({error:"La sesión activa no corresponde al expediente abierto."},{status:409,headers});
  if(Number(r.headers.get("content-length")||0)>32768)return Response.json({error:"Solicitud demasiado grande."},{status:413,headers});
  const raw=await r.text();if(Buffer.byteLength(raw)>32768)return Response.json({error:"Solicitud demasiado grande."},{status:413,headers});
  let v;try{v=JSON.parse(raw);}catch{return Response.json({error:"Solicitud inválida."},{status:400,headers});}
  if(!v||typeof v!=="object"||v.confirm!==true)return Response.json({error:"Confirma la operación de objetivos."},{status:400,headers});
  if(!["proposal","rejection",...(a.role==="owner"?["publication","review"]:["agreement"])].includes(v.kind))return Response.json({error:"Acción no permitida para este rol."},{status:403,headers});
  return Response.json({role:a.role,studentId:a.id,...await appendGoal(a.id,a.role,v)},{headers});
 }catch(e){return Response.json({error:e instanceof ExchangeInvalid||e instanceof ExchangeConflict?e.message:"No se confirmó el registro. Conserva tu texto y reintenta."},{status:e instanceof ExchangeInvalid?400:e instanceof ExchangeConflict?409:503,headers});}
}
