import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { currentUser, isOwner } from "@/lib/security";
import { download, readStore, writeStore } from "@/lib/storage";
import { transcribe, WHISPER_MODEL } from "@/lib/groq";
export const maxDuration = 120;
export async function POST(_request: Request, context: { params: Promise<{ sessionId: string }> }) {
  const user = await currentUser(); if (!isOwner(user)) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  try {
    const { sessionId } = await context.params;
    const store = await readStore();
    const session = store.sessions.find((s) => s.id === sessionId);
    if (!session) return NextResponse.json({ error: "Sesión no encontrada." }, { status: 404 });
    if (session.transcriptText) return NextResponse.json({ error: "Ya existe transcripción; no se sobrescribe el original." }, { status: 409 });
    const student = store.students.find((s) => s.id === session.studentId);
    if (!student || !student.consent.recording || !student.consent.storage) {
      return NextResponse.json({ error: "Falta consentimiento vigente para grabación y almacenamiento." }, { status: 403 });
    }
    if (!student.consent.externalProcessing || !student.consent.acceptedAt) {
      return NextResponse.json({ error: "Falta consentimiento vigente para enviar este audio a Groq." }, { status: 403 });
    }
    const audio = await download(session.fileId);
    const sha256 = createHash("sha256").update(audio).digest("hex");
    if (sha256 !== session.sha256) {
      return NextResponse.json({ error: "El SHA-256 del audio no coincide con el original registrado. Se bloqueó el envío." }, { status: 409 });
    }
    const result = await transcribe(audio, session.fileName, session.mimeType);
    session.transcriptText = result.text || "";
    session.transcriptLanguage = result.language || null;
    session.transcriptionModel = WHISPER_MODEL;
    session.segments = (result.segments || []).map((s, i) => ({
      id: "seg-" + (i + 1), start: Number(s.start || 0), end: Number(s.end || 0),
      text: String(s.text || "").trim(), speaker: "unknown" as const,
    })).filter((s) => s.text.length > 0);
    if (!session.segments.length && session.transcriptText) session.segments = [{ id: "seg-1", start: 0, end: 0, text: session.transcriptText, speaker: "unknown" }];
    session.status = "transcribed";
    session.speakerReviewed = false;
    await writeStore(store);
    return NextResponse.json({ session });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Falló la transcripción." }, { status: 502 });
  }
}
