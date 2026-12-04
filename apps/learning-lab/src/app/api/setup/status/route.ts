import { NextResponse, connection } from "next/server";
import { pilotDriveConfigured, PILOT_MAX } from "@/lib/pilot-drive";
import { configuredStudentId } from "@/lib/pilot-student";
export async function GET() {
 await connection();
 return NextResponse.json({
  authConfigured: Boolean(process.env.AUTH_USERNAME && process.env.AUTH_PASSWORD_HASH && (process.env.APP_SESSION_SECRET || "").length >= 32),
  studentAuthConfigured: Boolean(configuredStudentId() && process.env.ABDF_STUDENT_USERNAME && process.env.ABDF_STUDENT_PASSWORD_HASH && (process.env.APP_SESSION_SECRET || "").length >= 32),
  driveConfigured: pilotDriveConfigured(),
  groqConfigured: Boolean(process.env.GROQ_API_KEY),
  maxAudioBytes: PILOT_MAX
 }, { headers: {"Cache-Control":"no-store"} });
}