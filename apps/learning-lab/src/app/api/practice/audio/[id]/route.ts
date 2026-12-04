import {currentUser,isOwner} from "@/lib/security";
import {configuredStudentId,practiceStudent} from "@/lib/pilot-student";
import {practiceAudio} from "@/lib/pilot-drive";
export const maxDuration=60;
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}){
 try{
  const owner=await currentUser();const student=await practiceStudent();
  const studentId=isOwner(owner)?configuredStudentId():student?.studentId;
  if(!studentId)return new Response(null,{status:401,headers:{"Cache-Control":"no-store"}});
  const {id}=await params;
  return await practiceAudio(id,studentId,request.headers.get("range"));
 }catch{return new Response(null,{status:503,headers:{"Cache-Control":"no-store"}});}
}