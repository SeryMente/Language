import { NextResponse } from "next/server";
import { currentUser } from "@/lib/security";
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ authenticated: false }, { status: 401 });
  return NextResponse.json({ authenticated: true, username: user.username, role: user.role, forcePasswordChange: user.forcePasswordChange });
}
