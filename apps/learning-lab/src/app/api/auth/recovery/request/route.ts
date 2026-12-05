import {NextResponse,after} from "next/server";
import {z} from "zod";
import {recoveryEnabled,recoveryRequestOrigin,requestRecovery,trustedRecoveryIp} from "@/lib/email-recovery-service";
import {recoveryHeaders as headers,readRecoveryJson,RecoveryBodyError} from "@/lib/recovery-http";
const schema=z.object({role:z.enum(["owner","student"]),identifier:z.string().trim().min(1).max(254)}).strict();
export async function GET(){try{return NextResponse.json({enabled:recoveryEnabled()},{headers});}catch{return NextResponse.json({enabled:false},{headers});}}
export async function POST(r:Request){
 try{
  if(!recoveryEnabled())return NextResponse.json({error:"El restablecimiento por correo no está habilitado."},{status:503,headers});
  if(!recoveryRequestOrigin(r))return NextResponse.json({error:"Origen no autorizado."},{status:403,headers});
  const parsed=schema.safeParse(await readRecoveryJson(r,2048));if(!parsed.success)return NextResponse.json({error:"Solicitud inválida."},{status:400,headers});
  const ip=trustedRecoveryIp(r),{role,identifier}=parsed.data;
  // All syntactically valid submissions receive the same response before lookup or delivery.
  after(async()=>{if(!ip)return;try{await requestRecovery(role,identifier,ip);}catch{console.warn("ABDF_RECOVERY_REQUEST_NOT_CONFIRMED");}});
  return NextResponse.json({ok:true,message:"Si hay una cuenta registrada y habilitada, recibirás instrucciones en su correo. Revisa también la carpeta de correo no deseado."},{status:202,headers});
 }catch(e){return NextResponse.json({error:"No se pudo procesar la solicitud."},{status:e instanceof RecoveryBodyError?e.status:400,headers});}
}
