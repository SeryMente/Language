import {NextResponse} from "next/server";
import {z} from "zod";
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
  const data=z.object({username:z.string().min(1).max(254),password:z.string().min(1).max(200)}).parse(await request.json());
  const c=await getStudentCredentialForLogin(data.username);
  if(!c)return NextResponse.json({error:"El acceso estudiantil aún no está configurado."},{status:503,headers});
  const match=data.username.trim().toLowerCase()===c.username.toLowerCase();
  const valid=await verifyPassword(data.password,c.passwordHash);
  if(!match||!valid)return NextResponse.json({error:"Usuario o contraseña incorrectos."},{status:401,headers});
  const r=NextResponse.json({ok:true,username:c.username,role:c.role,studentId:c.studentId,forcePasswordChange:c.forcePasswordChange},{headers});
  r.cookies.set(studentCookie(),signStudent(c),studentCookieOptions);
  r.cookies.set(cookieName(),"",{...studentCookieOptions,maxAge:0});
  return r;
 }catch{return NextResponse.json({error:"No se pudo iniciar sesión. Comprueba los datos o consulta al docente."},{status:400,headers});}
}
export async function DELETE(request:Request){
 if(!sameOrigin(request))return NextResponse.json({error:"Origen no autorizado."},{status:403,headers});
 const r=NextResponse.json({ok:true},{headers});r.cookies.set(studentCookie(),"",{...studentCookieOptions,maxAge:0});return r;
}