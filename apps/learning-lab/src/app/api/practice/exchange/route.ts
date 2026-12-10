import {NextResponse} from "next/server";
import {currentUser,isOwner} from "@/lib/security";
import {configuredStudentId,practiceStudent,sameOrigin,pilotActorMatches} from "@/lib/pilot-student";
import {appendExchange,pedagogyView,ExchangeConflict,ExchangeInvalid} from "@/lib/pilot-drive";
const headers={"Cache-Control":"private, no-store"};
function scopeMatches(request:Request,id:string){const expected=request.headers.get("x-abdf-expected-student");return expected===null||expected===id;}
async function actor(){
 const [owner,student]=await Promise.all([currentUser(),practiceStudent()]);
 if(isOwner(owner)&&student)return null;
 if(isOwner(owner)){const id=configuredStudentId();return id?{role:"owner" as const,id}:null;}
 return student?{role:"student" as const,id:student.studentId}:null;
}
export async function GET(request:Request){
 try{
  const a=await actor();if(!a)return NextResponse.json({error:"Acceso no autorizado."},{status:401,headers});
  if(!pilotActorMatches(request,a.role,a.id)||!scopeMatches(request,a.id))return NextResponse.json({error:"La sesión activa no corresponde al expediente abierto."},{status:409,headers});
  const v=await pedagogyView(a.id);return NextResponse.json({role:a.role,studentId:a.id,items:v.items,writeMode:v.writeMode},{headers});
 }catch{return NextResponse.json({error:"No se pudo consultar el intercambio privado."},{status:503,headers});}
}
export async function POST(request:Request){
 if(!sameOrigin(request))return NextResponse.json({error:"Origen no autorizado."},{status:403,headers});
 try{
  const a=await actor();if(!a)return NextResponse.json({error:"Acceso no autorizado."},{status:401,headers});
  if(!pilotActorMatches(request,a.role,a.id)||!scopeMatches(request,a.id))return NextResponse.json({error:"La sesión activa no corresponde al expediente abierto."},{status:409,headers});
  const length=Number(request.headers.get("content-length")||0);
  if(length>16384)return NextResponse.json({error:"Contenido demasiado grande."},{status:413,headers});
  const raw=await request.text();if(Buffer.byteLength(raw)>16384)return NextResponse.json({error:"Contenido demasiado grande."},{status:413,headers});
  let value:unknown;try{value=JSON.parse(raw);}catch{return NextResponse.json({error:"Solicitud inválida."},{status:400,headers});}
  if(!value||typeof value!=="object"||!("share" in value)||value.share!==true)return NextResponse.json({error:"Confirma que deseas compartir el texto."},{status:400,headers});
  if(!("kind" in value)||(a.role==="owner"?!["feedback","history-feedback","message","read-receipt","vocabulary-entry"].includes(String(value.kind)):!["word","message","read-receipt","plan-decision"].includes(String(value.kind))))return NextResponse.json({error:"Acción no permitida para este rol."},{status:403,headers});
  return NextResponse.json({item:await appendExchange(a.id,a.role,value)},{headers});
 }catch(e){
  if(e instanceof ExchangeInvalid)return NextResponse.json({error:e.message},{status:400,headers});
  if(e instanceof ExchangeConflict)return NextResponse.json({error:e.message},{status:409,headers});
  return NextResponse.json({error:"No se confirmó la publicación. Conserva el texto y reintenta."},{status:503,headers});
 }
}
