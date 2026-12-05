import {NextResponse} from "next/server";
import {z} from "zod";
import {recoveryEnabled,recoveryRequestOrigin,finishRecovery,trustedRecoveryIp,RecoveryRateLimited} from "@/lib/email-recovery-service";
import {PasswordPolicyError} from "@/lib/password-policy";
import {RecoveryDenied} from "@/lib/email-recovery-core";
import {cookieName,cookieOptions} from "@/lib/security";
import {studentCookie,studentCookieOptions} from "@/lib/pilot-student";
import {recoveryHeaders as headers,readRecoveryJson,RecoveryBodyError} from "@/lib/recovery-http";
const schema=z.object({token:z.string().regex(/^[A-Za-z0-9_-]{43}$/),newPassword:z.string().min(8).max(200),confirmPassword:z.string().min(8).max(200)}).strict().refine(x=>x.newPassword===x.confirmPassword);
export async function POST(r:Request){
 try{
  if(!recoveryEnabled())return NextResponse.json({error:"El restablecimiento por correo no está habilitado."},{status:503,headers});
  if(!recoveryRequestOrigin(r))return NextResponse.json({error:"Origen no autorizado."},{status:403,headers});
  const parsed=schema.safeParse(await readRecoveryJson(r,4096));if(!parsed.success)return NextResponse.json({error:"Comprueba el código y las contraseñas (mínimo ocho caracteres)."},{status:400,headers});
  const role=await finishRecovery(parsed.data.token,parsed.data.newPassword,trustedRecoveryIp(r));
  const res=NextResponse.json({ok:true,role,message:"Contraseña restablecida. Inicia sesión de nuevo."},{headers});
  res.cookies.set(cookieName(),"",{...cookieOptions,maxAge:0});res.cookies.set(studentCookie(),"",{...studentCookieOptions,maxAge:0});return res;
 }catch(e){
  if(e instanceof PasswordPolicyError)return NextResponse.json({error:e.message},{status:422,headers});
  if(e instanceof RecoveryRateLimited)return NextResponse.json({error:"Demasiados intentos. Inténtalo más tarde."},{status:429,headers:{...headers,"Retry-After":"900"}});
  if(e instanceof RecoveryBodyError)return NextResponse.json({error:"Solicitud inválida."},{status:e.status,headers});
  return NextResponse.json({error:e instanceof RecoveryDenied?"Restablecimiento no válido. Solicita otro enlace o elige una contraseña diferente.":"No se confirmó el restablecimiento. Consulta al docente si no puedes iniciar sesión."},{status:e instanceof RecoveryDenied?403:503,headers});
 }
}
