import {PILOT_CHUNK,historicalUploadStatus,historicalUploadChunk,ExchangeInvalid} from "@/lib/pilot-drive";
import {sameOrigin} from "@/lib/pilot-student";
import {historyActor,historyError,privateHeaders,denied} from "../_shared";
export const maxDuration=60;
export async function POST(r:Request){
 if(!sameOrigin(r))return Response.json({error:"Origen no autorizado."},{status:403,headers:privateHeaders});
 try{const a=await historyActor();if(a?.role!=="owner")return denied();
  const token=r.headers.get("x-abdf-upload")||"";
  if(r.headers.get("x-abdf-status")==="1")return Response.json(await historicalUploadStatus(token,a.id),{headers:privateHeaders});
  const start=r.headers.get("x-abdf-offset"),len=Number(r.headers.get("content-length")||0);
  if(start===null||!/^\d+$/.test(start)||!Number.isSafeInteger(len)||len<0||len>PILOT_CHUNK)throw new ExchangeInvalid("Bloque histórico inválido.");
  const bytes=Buffer.from(await r.arrayBuffer());if(bytes.length>PILOT_CHUNK)throw new ExchangeInvalid("Bloque demasiado grande.");
  return Response.json(await historicalUploadChunk(token,a.id,Number(start),bytes),{headers:privateHeaders});
 }catch(e){return historyError(e);}
}
