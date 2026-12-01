import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, cookieName, cookieOptions, hashPassword, isOwner, signToken } from "@/lib/security";
import { readStore, writeStore } from "@/lib/storage";
const schema = z.object({ newPassword: z.string().min(14).max(200) });
export async function POST(request: Request) {
  const user = await currentUser();
  if (!isOwner(user)) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  try {
    const body = schema.parse(await request.json());
    const store = await readStore();
    store.auth = { username: user.username, passwordHash: await hashPassword(body.newPassword), forcePasswordChange: false };
    await writeStore(store);
    const response = NextResponse.json({ ok: true });
    response.cookies.set(cookieName(), signToken({ username: user.username, role: "owner", forcePasswordChange: false }), cookieOptions);
    return response;
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo cambiar la contraseña." }, { status: 503 });
  }
}
