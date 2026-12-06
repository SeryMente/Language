import {NextResponse} from "next/server";
import {z} from "zod";
import {currentUser,isOwner} from "@/lib/security";
import {configuredStudentId,practiceStudent,sameOrigin} from "@/lib/pilot-student";
import {beginPractice,listPractice,NOTICE,PILOT_MAX,normalizeAudioMime} from "@/lib/pilot-drive";
const headers={"Cache-Control":"private, no-store"};
export async function GET(){
 try{
  const owner=await currentUser();const student=await practiceStudent();
  const id=isOwner(owner)?configuredStudentId():student?.studentId;
  if(!id)return NextResponse.json({error:"No autenticado o sin asignación."},{status:401,headers});
  const items=await listPractice(id);
  return NextResponse.json({samples:items,role:isOwner(owner)?"owner":"student"},{headers});
 }catch{return NextResponse.json({error:"No se pudo recuperar el expediente privado. Reintenta."},{status:503,headers});}
}
export async function POST(request:Request){
 if(!sameOrigin(request))return NextResponse.json({error:"Origen no autorizado."},{status:403,headers});
 const student=await practiceStudent();
 if(!student)return NextResponse.json({error:"Acceso estudiantil no autorizado."},{status:401,headers});
 try{
  const body=z.object({draftId:z.string().uuid(),mimeType:z.string().max(100),sizeBytes:z.number().int().positive().max(PILOT_MAX),sha256:z.string().regex(/^[a-f0-9]{64}$/),noticeVersion:z.literal(NOTICE),recording:z.literal(true),storage:z.literal(true),task:z.string().max(100).optional(),planAgreementId:z.string().max(95).optional()}).parse(await request.json());
  const mimeType=normalizeAudioMime(body.mimeType);if(!mimeType)return NextResponse.json({error:"Formato de audio no admitido."},{status:415,headers});
  return NextResponse.json(await beginPractice({...body,mimeType,studentId:student.studentId}),{headers});
 }catch{return NextResponse.json({error:"No se pudo preparar la carga privada. La toma no se ha confirmado."},{status:503,headers});}
}