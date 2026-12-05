import { NextResponse } from "next/server";
import { z } from "zod";
import {loginAttemptAllowed} from "@/lib/auth-ledger";
import {readRecoveryJson,RecoveryBodyError} from "@/lib/recovery-http";
import { sameOrigin, studentCookie, studentCookieOptions } from "@/lib/pilot-student";
import { cookieName, cookieOptions, getCredential, signToken, verifyPassword } from "@/lib/security";
const schema = z.object({ username: z.string().min(1).max(254), password: z.string().min(1).max(200) });
export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no autorizado." }, { status: 403 }); try {
    const body = schema.parse(await readRecoveryJson(request,2048));
    if(!await loginAttemptAllowed(request,"owner",body.username))return NextResponse.json({error:"Demasiados intentos. Inténtalo más tarde."},{status:429,headers:{"Cache-Control":"no-store","Retry-After":"300"}});
    const credential = await getCredential();
    if (!credential) return NextResponse.json({ error: "La cuenta local aún no está configurada." }, { status: 503 });
    const submitted = body.username.trim().toLowerCase();
    const matches = submitted === credential.username.toLowerCase() || Boolean(credential.email && submitted === credential.email.toLowerCase());
    if (!matches || !(await verifyPassword(body.password, credential.passwordHash))) {
      return NextResponse.json({ error: "Usuario, correo o contraseña incorrectos." }, { status: 401 });
    }
    const token = signToken(credential);
    const response = NextResponse.json({ ok: true, username: credential.username, forcePasswordChange: credential.forcePasswordChange });
    response.cookies.set(cookieName(), token, cookieOptions);
    response.cookies.set(studentCookie(), "", {...studentCookieOptions,maxAge:0});
    return response;
  } catch (e) {
    if(e instanceof RecoveryBodyError)return NextResponse.json({error:"Solicitud inválida."},{status:e.status});
    return NextResponse.json({ error: "No se pudo iniciar sesión." }, { status: 400 });
  }
}