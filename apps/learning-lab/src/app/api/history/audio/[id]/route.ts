import {historicalAudio} from "@/lib/pilot-drive";
import {historyActor,privateHeaders} from "../../_shared";
export const maxDuration=60;
export async function GET(r:Request,{params}:{params:Promise<{id:string}>}){try{const a=await historyActor();if(!a)return new Response(null,{status:401,headers:privateHeaders});return await historicalAudio((await params).id,a.id,r.headers.get("range"));}catch{return new Response(null,{status:503,headers:privateHeaders});}}
