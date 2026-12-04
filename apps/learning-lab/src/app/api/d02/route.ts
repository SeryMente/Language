import {historyActor,denied,privateHeaders} from "../history/_shared";
import {sameOrigin} from "@/lib/pilot-student";
import {listD02,appendD02} from "@/lib/pilot-drive";
import {D02Invalid,D02Conflict} from "@/lib/d02-review.mjs";
function failed(e:unknown){return Response.json({error:e instanceof D02Invalid||e instanceof D02Conflict?e.message:"No se confirmó el expediente D02. Conserva el borrador y reintenta."},{status:e instanceof D02Invalid?400:e instanceof D02Conflict?409:503,headers:privateHeaders});}
export async function GET(){try{const a=await historyActor();if(!a)return denied();if(a.role!=="owner")return Response.json({error:"Reservado al docente."},{status:403,headers:privateHeaders});return Response.json({state:await listD02(a.id)},{headers:privateHeaders});}catch(e){return failed(e);}}
export async function POST(r:Request){
 if(!sameOrigin(r))return Response.json({error:"Origen no autorizado."},{status:403,headers:privateHeaders});
 try{
  const a=await historyActor();if(!a)return denied();if(a.role!=="owner")return Response.json({error:"Reservado al docente."},{status:403,headers:privateHeaders});
  if(Number(r.headers.get("content-length")||0)>32768)return Response.json({error:"Solicitud demasiado grande."},{status:413,headers:privateHeaders});
  const raw=await r.text();if(Buffer.byteLength(raw)>32768)return Response.json({error:"Solicitud demasiado grande."},{status:413,headers:privateHeaders});
  let v;try{v=JSON.parse(raw);}catch{return Response.json({error:"Solicitud inválida."},{status:400,headers:privateHeaders});}
  return Response.json(await appendD02(a.id,v),{headers:privateHeaders});
 }catch(e){return failed(e);}
}
