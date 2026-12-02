import { NextResponse } from "next/server";
import { currentUser, isOwner } from "@/lib/security";
import { readStore, writeStore } from "@/lib/storage";
import { analyze, buildAnalysis } from "@/lib/groq";
export const maxDuration = 120;
export async function POST(_request: Request, context: { params: Promise<{ sessionId: string }> }) {
  const user = await currentUser(); if (!isOwner(user)) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  try {
    const { sessionId } = await context.params;
    const store = await readStore();
    const session = store.sessions.find((s) => s.id === sessionId);
    if (!session?.transcriptText) return NextResponse.json({ error: "Transcribe primero." }, { status: 409 });
    if (!session.speakerReviewed) return NextResponse.json({ error: "Revisa y confirma hablantes antes de analizar." }, { status: 409 });
    if (session.analysisId) return NextResponse.json({ error: "Ya existe análisis. No se sobrescribe." }, { status: 409 });
    const student = store.students.find((s) => s.id === session.studentId);
    if (!student) return NextResponse.json({ error: "Estudiante no encontrado." }, { status: 404 });
    if (!student.consent.externalProcessing || !student.consent.acceptedAt) {
      return NextResponse.json({ error: "Falta consentimiento vigente para enviar la transcripción a Groq." }, { status: 403 });
    }
    const generated = await analyze({ objectives: student.objectives, interests: student.interests, criteria: student.criteria, segments: session.segments, task: session.task });
    const analysis = buildAnalysis(student.id, session.id, student.criteria, session.segments, generated);
    store.analyses.push(analysis); session.status = "analyzed"; session.analysisId = analysis.id;
    await writeStore(store);
    return NextResponse.json({ analysis });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Falló el análisis." }, { status: 502 });
  }
}
