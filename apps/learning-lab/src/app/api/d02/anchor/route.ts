import {historyActor,denied,privateHeaders} from "../../history/_shared";
import {sameOrigin} from "@/lib/pilot-student";
import {reserveD02Anchor} from "@/lib/pilot-drive";
import {D02Conflict,D02Invalid} from "@/lib/d02-review.mjs";
import {z} from "zod";
export async function POST(r:Request){
 if(!sameOrigin(r)||!r.headers.get("origin"))return Response.json({error:"Origen no autorizado."},{status:403,headers:privateHeaders});
 try{
  const a=await historyActor();if(!a)return denied();if(a.role!=="owner")return Response.json({error:"Reservado al docente."},{status:403,headers:privateHeaders});
  if(Number(r.headers.get("content-length")||0)>1024)return Response.json({error:"Solicitud demasiado grande."},{status:413,headers:privateHeaders});
  const raw=await r.text();if(Buffer.byteLength(raw)>1024)return Response.json({error:"Solicitud demasiado grande."},{status:413,headers:privateHeaders});
  let v;try{v=z.object({expectedHead:z.string().regex(/^[a-f0-9]{64}$/),confirm:z.literal(true)}).strict().parse(JSON.parse(raw));}catch{return Response.json({error:"Solicitud de reserva inválida."},{status:400,headers:privateHeaders});}
  return Response.json({anchor:await reserveD02Anchor(a.id,v.expectedHead),activated:false},{headers:privateHeaders});
 }catch(e){return Response.json({error:e instanceof D02Conflict||e instanceof D02Invalid?e.message:"No se confirmó la reserva del ancla."},{status:e instanceof D02Conflict?409:e instanceof D02Invalid?400:503,headers:privateHeaders});}
}
