import {previewOwner,mayPreview,previewHeaders} from "@/lib/pilot-preview";
import {practiceAudio,historicalAudio} from "@/lib/pilot-drive";
export const maxDuration=60;
export async function GET(r:Request,{params}:{params:Promise<{id:string}>}){
 try{if(!await previewOwner())return new Response(null,{status:401,headers:previewHeaders});
 const u=new URL(r.url),student=u.searchParams.get("studentId")||"",kind=u.searchParams.get("kind");
 if(!mayPreview(student)||!["practice","history"].includes(kind||""))return new Response(null,{status:404,headers:previewHeaders});
 const id=(await params).id,range=r.headers.get("range");
 return kind==="practice"?await practiceAudio(id,student,range):await historicalAudio(id,student,range);
 }catch{return new Response(null,{status:503,headers:previewHeaders});}
}
