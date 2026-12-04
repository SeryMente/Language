import {NextResponse} from "next/server";
import {z} from "zod";
import {sameOrigin} from "@/lib/pilot-student";
import {cookieName,cookieOptions} from "@/lib/security";
import {recoverOwner,RecoveryDenied} from "@/lib/owner-recovery";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
const schema=z.object({code:z.string().regex(/^[A-Za-z0-9_-]{43}$/),newPassword:z.string().min(14).max(200)}).strict();
export async function POST(r:Request){
 const site=r.headers.get("sec-fetch-site");
 if(!r.headers.get("origin")||!sameOrigin(r)||(site&&site!=="same-origin"))return NextResponse.json({error:"Origen no autorizado."},{status:403,headers});
 if(Number(r.headers.get("content-length")||0)>4096)return NextResponse.json({error:"Solicitud demasiado grande."},{status:413,headers});
 let data;
 try{const body=await r.text();if(Buffer.byteLength(body)>4096)return NextResponse.json({error:"Solicitud demasiado grande."},{status:413,headers});data=schema.parse(JSON.parse(body));}
 catch{return NextResponse.json({error:"Solicitud de recuperación inválida."},{status:400,headers});}
 try{await recoverOwner(data.code,data.newPassword);
 const response=NextResponse.json({ok:true,message:"Contraseña restablecida. Inicia sesión con tu nueva contraseña."},{headers});
 response.cookies.set(cookieName(),"",{...cookieOptions,maxAge:0});return response;
 }catch(e){return NextResponse.json({error:e instanceof RecoveryDenied?e.message:"No se confirmó el restablecimiento. No reutilices el código si pudo haberse consumido; consulta al administrador."},{status:e instanceof RecoveryDenied?403:503,headers});}
}
