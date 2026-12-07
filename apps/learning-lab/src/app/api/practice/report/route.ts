import {historyActor,denied,privateHeaders} from "../../history/_shared";
import {listStudentReportView} from "@/lib/pilot-drive";
export async function GET(){
 try{
  const a=await historyActor();if(!a)return denied();
  if(a.role!=="student")return Response.json({error:"Usa la consulta docente autorizada."},{status:403,headers:privateHeaders});
  return Response.json(await listStudentReportView(a.id),{headers:privateHeaders});
 }catch{return Response.json({error:"No se pudo confirmar el informe compartido."},{status:503,headers:privateHeaders});}
}
