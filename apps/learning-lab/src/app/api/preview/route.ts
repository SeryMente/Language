import {z} from "zod";
import {sameOrigin} from "@/lib/pilot-student";
import {previewOwner,previewRoster,mayPreview,previewSnapshot,previewHeaders} from "@/lib/pilot-preview";
export const maxDuration=60;
export async function GET(){
 try{if(!await previewOwner())return Response.json({error:"Consulta docente no autorizada."},{status:401,headers:previewHeaders});
 return Response.json({actor:"owner",students:previewRoster()},{headers:previewHeaders});}
 catch{return Response.json({error:"No se confirmó el registro de asignaciones."},{status:503,headers:previewHeaders});}
}
export async function POST(r:Request){
 if(!sameOrigin(r)||!r.headers.get("origin"))return Response.json({error:"Origen no autorizado."},{status:403,headers:previewHeaders});
 try{const owner=await previewOwner();if(!owner)return Response.json({error:"Consulta docente no autorizada."},{status:401,headers:previewHeaders});
 if(Number(r.headers.get("content-length")||0)>2048)return Response.json({error:"Solicitud demasiado grande."},{status:413,headers:previewHeaders});
 const raw=await r.text();if(Buffer.byteLength(raw)>2048)return Response.json({error:"Solicitud demasiado grande."},{status:413,headers:previewHeaders});
 let value;try{value=z.object({studentId:z.string().uuid(),requestId:z.string().uuid()}).strict().parse(JSON.parse(raw));}catch{return Response.json({error:"Consulta inválida."},{status:400,headers:previewHeaders});}
 if(!mayPreview(value.studentId))return Response.json({error:"Asignación no autorizada."},{status:404,headers:previewHeaders});
 return Response.json({actor:"owner",mode:"read-only-preview",...await previewSnapshot(value.studentId,owner.username,value.requestId)},{headers:previewHeaders});
 }catch{return Response.json({error:"No se confirmó la consulta privada."},{status:503,headers:previewHeaders});}
}
