import {NextResponse} from "next/server";
import {z} from "zod";
import {recoveryEnabled,recoveryRequestOrigin,finishRecovery} from "@/lib/email-recovery-service";
import {RecoveryDenied} from "@/lib/email-recovery-core";
import {cookieName,cookieOptions} from "@/lib/security";
import {studentCookie,studentCookieOptions} from "@/lib/pilot-student";
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"};
const schema=z.object({token:z.string().regex(/^[A-Za-z0-9_-]{43}$/),newPassword:z.string().min(8).max(200),confirmPassword:z.string().min(8).max(200)}).strict().refine(x=>x.newPassword===x.confirmPassword);
export async function POST(r:Request){
 try{
  if(!recoveryEnabled())return NextResponse.json({error:"El restablecimiento por correo no está habilitado."},{status:503,headers});
  if(!recoveryRequestOrigin(r))return NextResponse.json({error:"Origen no autorizado."},{status:403,headers});
  if(Number(r.headers.get("content-length")||0)>4096)return NextResponse.json({error:"Solicitud demasiado grande."},{status:413,headers});
  const body=await r.text();if(Buffer.byteLength(body)>4096)return NextResponse.json({error:"Solicitud demasiado grande."},{status:413,headers});
  const parsed=schema.safeParse(JSON.parse(body));if(!parsed.success)return NextResponse.json({error:"Comprueba el código y las contraseñas (mínimo ocho caracteres)."},{status:400,headers});
  const role=await finishRecovery(parsed.data.token,parsed.data.newPassword);
  const res=NextResponse.json({ok:true,role,message:"Contraseña restablecida. Inicia sesión de nuevo."},{headers});
  res.cookies.set(cookieName(),"",{...cookieOptions,maxAge:0});res.cookies.set(studentCookie(),"",{...studentCookieOptions,maxAge:0});return res;
 }catch(e){
  return NextResponse.json({error:e instanceof RecoveryDenied?"Restablecimiento no válido. Solicita otro enlace o elige una contraseña diferente.":"No se confirmó el restablecimiento. Consulta al docente si no puedes iniciar sesión."},{status:e instanceof RecoveryDenied?403:503,headers});
 }
}
