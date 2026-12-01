import { NextResponse } from "next/server";
import { cookieName } from "@/lib/security";
export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(cookieName(), "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
  return response;
}
