import {NextResponse} from "next/server";
import {z} from "zod";
import {loginAttemptAllowed} from "@/lib/auth-ledger";
import {readRecoveryJson,RecoveryBodyError} from "@/lib/recovery-http";
import {cookieName,verifyPassword} from "@/lib/security";
import {currentStudent,getStudentCredentialForLogin,sameOrigin,signStudent,studentCookie,studentCookieOptions} from "@/lib/pilot-student";
const headers={"Cache-Control":"private, no-store"};
export async function GET(){
 const u=await currentStudent();
 if(!u)return NextResponse.json({authenticated:false},{status:401,headers});
 return NextResponse.json({authenticated:true,username:u.username,role:u.role,studentId:u.studentId,forcePasswordChange:u.forcePasswordChange},{headers});
}
export async function POST(request:Request){
 if(!sameOrigin(request))return NextResponse.json({error:"Origen no autorizado."},{status:403,headers});
 try{
  const data=z.object({username:z.string().min(1).max(254),password:z.string().min(1).max(200)}).parse(await readRecoveryJson(request,2048));
  if(!await loginAttemptAllowed(request,"student",data.username))return NextResponse.json({error:"Demasiados intentos. Inténtalo más tarde."},{status:429,headers:{...headers,"Retry-After":"300"}});
  const c=await getStudentCredentialForLogin(data.username);
  if(!c)return NextResponse.json({error:"El acceso estudiantil aún no está configurado."},{status:503,headers});
  const submitted=data.username.trim().toLowerCase(),match=submitted===c.username.toLowerCase()||Boolean(c.email&&submitted===c.email.toLowerCase());
  const valid=await verifyPassword(data.password,c.passwordHash);
  if(!match||!valid)return NextResponse.json({error:"Usuario o contraseña incorrectos."},{status:401,headers});
  const r=NextResponse.json({ok:true,username:c.username,role:c.role,studentId:c.studentId,forcePasswordChange:c.forcePasswordChange},{headers});
  r.cookies.set(studentCookie(),signStudent(c),studentCookieOptions);
  r.cookies.set(cookieName(),"",{...studentCookieOptions,maxAge:0});
  return r;
 }catch(e){if(e instanceof RecoveryBodyError)return NextResponse.json({error:"Solicitud inválida."},{status:e.status,headers});return NextResponse.json({error:"No se pudo iniciar sesión. Comprueba los datos o consulta al docente."},{status:400,headers});}
}
export async function DELETE(request:Request){
 if(!sameOrigin(request))return NextResponse.json({error:"Origen no autorizado."},{status:403,headers});
 const r=NextResponse.json({ok:true},{headers});r.cookies.set(studentCookie(),"",{...studentCookieOptions,maxAge:0});return r;
}