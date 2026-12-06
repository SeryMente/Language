import {historyActor,denied,privateHeaders} from "../../history/_shared";
import {sameOrigin} from "@/lib/pilot-student";
import {appendD02} from "@/lib/pilot-drive";
import {D02Invalid,D02Conflict} from "@/lib/d02-review.mjs";
import {executePilotLanguage} from "@/lib/pilot-language-provider";
export const maxDuration=120;
export async function POST(r:Request){
 if(!sameOrigin(r)||!r.headers.get("origin"))return Response.json({error:"Origen no autorizado."},{status:403,headers:privateHeaders});
 try{
  const a=await historyActor();if(!a)return denied();
  if(a.role!=="owner")return Response.json({error:"Reservado al docente."},{status:403,headers:privateHeaders});
  if(Number(r.headers.get("content-length")||0)>512*1024)return Response.json({error:"Solicitud demasiado grande."},{status:413,headers:privateHeaders});
  const body=await r.text();if(Buffer.byteLength(body)>512*1024)return Response.json({error:"Solicitud demasiado grande."},{status:413,headers:privateHeaders});
  let value;try{value=JSON.parse(body);}catch{return Response.json({error:"Solicitud inválida."},{status:400,headers:privateHeaders});}
  if(value?.kind==="language-request")return Response.json(await executePilotLanguage(a.id,value),{headers:privateHeaders});
  if(value?.kind==="language-review")return Response.json(await appendD02(a.id,value),{headers:privateHeaders});
  return Response.json({error:"Operación lingüística no permitida."},{status:400,headers:privateHeaders});
 }catch(e){return Response.json({error:e instanceof D02Invalid||e instanceof D02Conflict?e.message:"No se confirmó el procesamiento. Consulta el intento conservado; no se reenvía automáticamente."},{status:e instanceof D02Invalid?400:e instanceof D02Conflict?409:503,headers:privateHeaders});}
}
