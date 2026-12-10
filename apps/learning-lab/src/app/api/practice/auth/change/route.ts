import {NextResponse} from "next/server";
import {z} from "zod";
import {hashPassword,verifyPassword} from "@/lib/security";
import {studentSessionMatchesCredential} from "@/lib/student-auth-core";
import {enforcePasswordPolicy,PasswordPolicyError} from "@/lib/password-policy";
import {currentStudent,getStudentCredential,sameOrigin,pilotActorMatches,saveStudentCredential,signStudent,studentCookie,studentCookieOptions} from "@/lib/pilot-student";
const headers={"Cache-Control":"private, no-store"};
export async function POST(request:Request){
 if(!sameOrigin(request))return NextResponse.json({error:"Origen no autorizado."},{status:403,headers});
 const user=await currentStudent();
 if(!user)return NextResponse.json({error:"No autenticado."},{status:401,headers});
 if(!pilotActorMatches(request,"student",user.studentId))return NextResponse.json({error:"La sesión activa no corresponde a la cuenta que inició el cambio."},{status:409,headers});
 try{
  const body=z.object({newPassword:z.string().min(8).max(200)}).parse(await request.json());
  const c=await getStudentCredential(user.studentId);
  if(!c||!studentSessionMatchesCredential(user,c,process.env.APP_SESSION_SECRET||""))return NextResponse.json({error:"Identidad inválida."},{status:409,headers});
  enforcePasswordPolicy(body.newPassword,c.username);
  if(await verifyPassword(body.newPassword,c.passwordHash))return NextResponse.json({error:"La contraseña nueva debe ser diferente."},{status:400,headers});
  const next={...c,passwordHash:await hashPassword(body.newPassword),forcePasswordChange:false};
  await saveStudentCredential(next,c);
  const r=NextResponse.json({ok:true},{headers});r.cookies.set(studentCookie(),signStudent(next),studentCookieOptions);return r;
 }catch(e){if(e instanceof PasswordPolicyError)return NextResponse.json({error:e.message},{status:422,headers});return NextResponse.json({error:"No se pudo guardar y comprobar la contraseña nueva. El acceso protegido permanece limitado."},{status:503,headers});}
}