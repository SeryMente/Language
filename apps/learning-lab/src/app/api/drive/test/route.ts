import { NextResponse } from "next/server";
import { currentUser, isOwner } from "@/lib/security";
import { testDrive } from "@/lib/storage";
export async function POST() {
  const user = await currentUser();
  if (!isOwner(user)) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  try { return NextResponse.json({ ok: true, ...(await testDrive()) }); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo probar Drive." }, { status: 503 }); }
}
