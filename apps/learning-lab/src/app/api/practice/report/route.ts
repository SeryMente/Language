import {historyActor,denied,privateHeaders} from "../../history/_shared";
import {listStudentReportView} from "@/lib/pilot-drive";
import {pilotActorMatches} from "@/lib/pilot-student";
export async function GET(request:Request){
 try{
  const a=await historyActor();if(!a)return denied();
  if(a.role!=="student")return Response.json({error:"Usa la consulta docente autorizada."},{status:403,headers:privateHeaders});
  if(!pilotActorMatches(request,a.role,a.id))return Response.json({error:"La sesión activa no corresponde al expediente abierto."},{status:409,headers:privateHeaders});
  return Response.json(await listStudentReportView(a.id),{headers:privateHeaders});
 }catch{return Response.json({error:"No se pudo confirmar el informe compartido."},{status:503,headers:privateHeaders});}
}
