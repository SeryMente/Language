import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, cookieName, cookieOptions, getCredential, hashPassword, isOwner, saveCredential, signToken, verifyPassword } from "@/lib/security";
const schema = z.object({ newPassword: z.string().min(14).max(200) });
export async function POST(request: Request) {
  const user = await currentUser();
  if (!isOwner(user)) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  try {
    const body = schema.parse(await request.json());
    const credential = await getCredential();
    if (!credential || credential.username.toLowerCase() !== user.username.toLowerCase()) {
      return NextResponse.json({ error: "No se encontró la cuenta local que inició sesión." }, { status: 409 });
    }
    if (await verifyPassword(body.newPassword, credential.passwordHash)) {
      return NextResponse.json({ error: "La nueva contraseña debe ser distinta de la temporal." }, { status: 400 });
    }
    await saveCredential({ ...credential, passwordHash: await hashPassword(body.newPassword), forcePasswordChange: false });
    const response = NextResponse.json({ ok: true, message: "Contraseña actualizada localmente." });
    response.cookies.set(cookieName(), signToken({ username: user.username, role: "owner", forcePasswordChange: false }), cookieOptions);
    return response;
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo cambiar la contraseña." }, { status: 400 });
  }
}