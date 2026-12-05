import { NextResponse } from "next/server";
import { z } from "zod";
import { sameOrigin } from "@/lib/pilot-student";
import { ownerSessionMatchesCredential } from "@/lib/auth-core";
import { enforcePasswordPolicy, PasswordPolicyError } from "@/lib/password-policy";
import { currentUser, cookieName, cookieOptions, getCredential, hashPassword, isAuthenticatedOwner, saveCredential, signToken, verifyPassword } from "@/lib/security";
const schema = z.object({ newPassword: z.string().min(8).max(200) });
export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no autorizado." }, { status: 403 }); const user = await currentUser();
  if (!isAuthenticatedOwner(user)) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  try {
    const body = schema.parse(await request.json());
    const credential = await getCredential();
    if (!credential || !ownerSessionMatchesCredential(user,credential,process.env.APP_SESSION_SECRET||"")) {
      return NextResponse.json({ error: "No se encontró la cuenta local que inició sesión." }, { status: 409 });
    }
    enforcePasswordPolicy(body.newPassword,credential.username,credential.email);
    if (await verifyPassword(body.newPassword, credential.passwordHash)) {
      return NextResponse.json({ error: "La nueva contraseña debe ser distinta de la temporal." }, { status: 400 });
    }
    const nextCredential = { ...credential, passwordHash: await hashPassword(body.newPassword), forcePasswordChange: false }; await saveCredential(nextCredential,credential);
    const response = NextResponse.json({ ok: true, message: "Contraseña actualizada y comprobada." });
    response.cookies.set(cookieName(), signToken(nextCredential), cookieOptions);
    return response;
  } catch (e) {
    if(e instanceof PasswordPolicyError)return NextResponse.json({error:e.message},{status:422});
    return NextResponse.json({ error: "No se pudo guardar y comprobar la contraseña." }, { status: 400 });
  }
}