import {listHistory,publishHistory} from "@/lib/pilot-drive";
import {sameOrigin} from "@/lib/pilot-student";
import {historyActor,historyError,privateHeaders,denied,bodyJSON} from "./_shared";
export const maxDuration=60;
export async function GET(){try{const a=await historyActor();if(!a)return denied();return Response.json({role:a.role,sessions:await listHistory(a.id)},{headers:privateHeaders});}catch(e){return historyError(e);}}
export async function POST(r:Request){
 if(!sameOrigin(r))return Response.json({error:"Origen no autorizado."},{status:403,headers:privateHeaders});
 try{const a=await historyActor();if(a?.role!=="owner")return denied();return Response.json({session:await publishHistory(a.id,await bodyJSON(r))},{headers:privateHeaders});}catch(e){return historyError(e);}
}
