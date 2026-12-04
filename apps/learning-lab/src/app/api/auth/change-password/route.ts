import { NextResponse } from "next/server";
import { z } from "zod";
import {guardOwnerPasswordChange} from "@/lib/owner-recovery";
import { sameOrigin } from "@/lib/pilot-student";
import { currentUser, cookieName, cookieOptions, getCredential, hashPassword, isAuthenticatedOwner, saveCredential, signToken, verifyPassword } from "@/lib/security";
const schema = z.object({ newPassword: z.string().min(14).max(200) });
export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no autorizado." }, { status: 403 }); const user = await currentUser();
  if (!isAuthenticatedOwner(user)) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  try {
    const body = schema.parse(await request.json());
    const credential = await getCredential();
    if (!credential || credential.username.toLowerCase() !== user.username.toLowerCase()) {
      return NextResponse.json({ error: "No se encontró la cuenta local que inició sesión." }, { status: 409 });
    }
    if (await verifyPassword(body.newPassword, credential.passwordHash)) {
      return NextResponse.json({ error: "La nueva contraseña debe ser distinta de la temporal." }, { status: 400 });
    }
    const nextCredential = { ...credential, passwordHash: await hashPassword(body.newPassword), forcePasswordChange: false }; await guardOwnerPasswordChange(credential); await saveCredential(nextCredential);
    const response = NextResponse.json({ ok: true, message: "Contraseña actualizada y comprobada." });
    response.cookies.set(cookieName(), signToken(nextCredential), cookieOptions);
    return response;
  } catch {
    return NextResponse.json({ error: "No se pudo guardar y comprobar la contraseña." }, { status: 400 });
  }
}