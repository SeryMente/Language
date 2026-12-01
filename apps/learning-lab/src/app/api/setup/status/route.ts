import { NextResponse } from "next/server";
import { driveConfigured } from "@/lib/storage";
import { currentUser } from "@/lib/security";
const hasAuthConfig = () => Boolean(process.env.AUTH_USERNAME && process.env.AUTH_PASSWORD_HASH && process.env.APP_SESSION_SECRET);
export async function GET() {
  await currentUser();
  return NextResponse.json({
    authConfigured: hasAuthConfig(),
    driveConfigured: driveConfigured(),
    groqConfigured: Boolean(process.env.GROQ_API_KEY),
    maxAudioBytes: Number(process.env.MAX_AUDIO_UPLOAD_BYTES || 25 * 1024 * 1024),
  });
}
