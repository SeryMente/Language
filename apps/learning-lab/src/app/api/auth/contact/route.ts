import {NextResponse} from "next/server";
import {contactStatus,changeVerifiedContact} from "@/lib/contact-change-service";
import {recoveryHeaders,readRecoveryJson,RecoveryBodyError} from "@/lib/recovery-http";
import {recoveryRequestOrigin} from "@/lib/email-recovery-service";
import {RecoveryDenied} from "@/lib/email-recovery-core";
import {cookieName,cookieOptions} from "@/lib/security";
import {studentCookie,studentCookieOptions} from "@/lib/pilot-student";
export async function GET(request:Request){try{const status=await contactStatus(request);return NextResponse.json(status??{error:"Acceso no autorizado."},{status:status?200:401,headers:recoveryHeaders});}catch(e){return NextResponse.json({error:"No se confirmó la configuración de correo de la cuenta abierta."},{status:e instanceof RecoveryDenied?403:503,headers:recoveryHeaders});}}
export async function POST(request:Request){
 try{
  if(!recoveryRequestOrigin(request))return NextResponse.json({error:"Origen no autorizado."},{status:403,headers:recoveryHeaders});
  const result=await changeVerifiedContact(request,await readRecoveryJson(request,4096));
  const response=NextResponse.json(result,{headers:recoveryHeaders});
  if(result.status==="changed"){
   response.cookies.set(cookieName(),"",{...cookieOptions,maxAge:0});
   response.cookies.set(studentCookie(),"",{...studentCookieOptions,maxAge:0});
  }
  return response;
 }catch(e){return NextResponse.json({error:"No se confirmó el cambio de correo. No se modifica la dirección sin ambas pruebas."},{status:e instanceof RecoveryBodyError?e.status:e instanceof RecoveryDenied?403:503,headers:recoveryHeaders});}
}
