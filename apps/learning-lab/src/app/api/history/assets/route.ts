import {beginHistoricalAsset} from "@/lib/pilot-drive";
import {sameOrigin} from "@/lib/pilot-student";
import {historyActor,historyError,privateHeaders,denied,bodyJSON} from "../_shared";
export async function POST(r:Request){
 if(!sameOrigin(r))return Response.json({error:"Origen no autorizado."},{status:403,headers:privateHeaders});
 try{const a=await historyActor();if(a?.role!=="owner")return denied();return Response.json(await beginHistoricalAsset({...await bodyJSON(r),studentId:a.id}),{headers:privateHeaders});}catch(e){return historyError(e);}
}
