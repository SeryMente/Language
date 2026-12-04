import {NextResponse} from "next/server";
import {practiceStudent,sameOrigin} from "@/lib/pilot-student";
import {PILOT_CHUNK,practiceUploadChunk,practiceUploadStatus} from "@/lib/pilot-drive";
export const maxDuration=60;
const headers={"Cache-Control":"private, no-store"};
export async function POST(request:Request){
 if(!sameOrigin(request))return NextResponse.json({error:"Origen no autorizado."},{status:403,headers});
 const student=await practiceStudent();
 if(!student)return NextResponse.json({error:"Acceso estudiantil no autorizado."},{status:401,headers});
 try{
  const token=request.headers.get("x-abdf-upload")||"";
  if(request.headers.get("x-abdf-status")==="1")return NextResponse.json(await practiceUploadStatus(token,student.studentId),{headers});
  const start=request.headers.get("x-abdf-offset");
  const len=Number(request.headers.get("content-length")||0);
  if(start===null||!/^\d+$/.test(start)||!Number.isSafeInteger(len)||len<0||len>PILOT_CHUNK)return NextResponse.json({error:"Bloque inválido."},{status:400,headers});
  const bytes=Buffer.from(await request.arrayBuffer());
  if(bytes.length>PILOT_CHUNK)return NextResponse.json({error:"Bloque demasiado grande."},{status:413,headers});
  return NextResponse.json(await practiceUploadChunk(token,student.studentId,Number(start),bytes),{headers});
 }catch{return NextResponse.json({error:"No hay confirmación de carga. Conserva la toma y reintenta."},{status:503,headers});}
}