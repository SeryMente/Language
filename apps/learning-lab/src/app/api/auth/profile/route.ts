import {NextResponse} from "next/server";
import {accountProfile} from "@/lib/profile-service";
import {recoveryHeaders,readRecoveryJson,RecoveryBodyError} from "@/lib/recovery-http";
import {RecoveryDenied} from "@/lib/email-recovery-core";
import {ProfileConflict,ProfileInvalid} from "@/lib/profile-core";
export const runtime="nodejs";
function error(e:unknown){
 const status=e instanceof RecoveryBodyError?e.status:e instanceof RecoveryDenied?403:e instanceof ProfileInvalid?400:e instanceof ProfileConflict?409:503;
 return NextResponse.json({error:status===409?"El perfil cambió. Actualiza antes de volver a guardar.":status===400?"Datos o fotografía inválidos.":"No se confirmó el perfil."},{status,headers:recoveryHeaders});
}
export async function GET(request:Request){
 try{const view=await accountProfile(request);return NextResponse.json(view??{error:"Acceso no autorizado."},{status:view?200:401,headers:recoveryHeaders});}catch(e){return error(e);}
}
export async function POST(request:Request){
 try{const view=await accountProfile(request,true,await readRecoveryJson(request,3*1024*1024));return NextResponse.json(view??{error:"Acceso no autorizado."},{status:view?200:401,headers:recoveryHeaders});}catch(e){return error(e);}
}
