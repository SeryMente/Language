import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, cookieName, cookieOptions, getCredential, hashPassword, isAuthenticatedOwner, saveCredential, signToken, verifyPassword } from "@/lib/security";
const schema = z.object({ newPassword: z.string().min(14).max(200) });
export async function POST(request: Request) {
  const user = await currentUser();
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
    const nextCredential = { ...credential, passwordHash: await hashPassword(body.newPassword), forcePasswordChange: false }; await saveCredential(nextCredential);
    const response = NextResponse.json({ ok: true, message: "Contraseña actualizada localmente." });
    response.cookies.set(cookieName(), signToken(nextCredential), cookieOptions);
    return response;
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo cambiar la contraseña." }, { status: 400 });
  }
}