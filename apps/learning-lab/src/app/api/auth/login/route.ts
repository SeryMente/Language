import { NextResponse } from "next/server";
import { z } from "zod";
import { cookieName, cookieOptions, getCredential, signToken, verifyPassword } from "@/lib/security";
const schema = z.object({ username: z.string().min(1).max(254), password: z.string().min(1).max(200) });
export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json());
    const credential = await getCredential();
    if (!credential) return NextResponse.json({ error: "La cuenta local aún no está configurada." }, { status: 503 });
    const submitted = body.username.trim().toLowerCase();
    const matches = submitted === credential.username.toLowerCase() || Boolean(credential.email && submitted === credential.email.toLowerCase());
    if (!matches || !(await verifyPassword(body.password, credential.passwordHash))) {
      return NextResponse.json({ error: "Usuario, correo o contraseña incorrectos." }, { status: 401 });
    }
    const token = signToken({ username: credential.username, role: "owner", forcePasswordChange: credential.forcePasswordChange });
    const response = NextResponse.json({ ok: true, username: credential.username, forcePasswordChange: credential.forcePasswordChange });
    response.cookies.set(cookieName(), token, cookieOptions);
    return response;
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo iniciar sesión." }, { status: 400 });
  }
}