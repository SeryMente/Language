import { NextResponse } from "next/server";
import { z } from "zod";
import { cookieName, cookieOptions, getCredential, signToken, verifyPassword } from "@/lib/security";
const schema = z.object({ username: z.string().min(1).max(60), password: z.string().min(1).max(200) });
export async function POST(request: Request) {
  try {
    const body = schema.parse(await request.json());
    const credential = await getCredential();
    if (!credential) return NextResponse.json({ error: "La cuenta walter aún no está configurada en los secretos del servidor." }, { status: 503 });
    const username = body.username.trim().toLowerCase();
    if (username !== credential.username.toLowerCase() || !(await verifyPassword(body.password, credential.passwordHash))) {
      return NextResponse.json({ error: "Usuario o contraseña incorrectos." }, { status: 401 });
    }
    const token = signToken({ username, role: "owner", forcePasswordChange: credential.forcePasswordChange });
    const response = NextResponse.json({ ok: true, forcePasswordChange: credential.forcePasswordChange });
    response.cookies.set(cookieName(), token, cookieOptions);
    return response;
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo iniciar sesión." }, { status: 400 });
  }
}
