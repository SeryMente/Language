import { NextResponse } from "next/server";
import { driveConfigured } from "@/lib/storage";
import { currentUser, getCredential } from "@/lib/security";
export async function GET() {
  await currentUser();
  const credential = await getCredential();
  return NextResponse.json({
    authConfigured: Boolean(credential),
    driveConfigured: driveConfigured(),
    groqConfigured: Boolean(process.env.GROQ_API_KEY),
    localOnly: true,
    maxAudioBytes: Number(process.env.MAX_AUDIO_UPLOAD_BYTES || 25 * 1024 * 1024),
  });
}