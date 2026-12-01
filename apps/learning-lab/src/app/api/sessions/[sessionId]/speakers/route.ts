import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, isOwner } from "@/lib/security";
import { readStore, writeStore } from "@/lib/storage";
const schema = z.object({ assignments: z.array(z.object({ segmentId: z.string(), speaker: z.enum(["student", "teacher", "unknown"]) })).min(1), confirmReview: z.boolean() });
export async function POST(request: Request, context: { params: Promise<{ sessionId: string }> }) {
  const user = await currentUser(); if (!isOwner(user)) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  try {
    const body = schema.parse(await request.json());
    const { sessionId } = await context.params;
    const store = await readStore();
    const session = store.sessions.find((s) => s.id === sessionId);
    if (!session || !session.transcriptText) return NextResponse.json({ error: "Transcripción no encontrada." }, { status: 404 });
    const assignment = new Map(body.assignments.map((a) => [a.segmentId, a.speaker]));
    session.segments = session.segments.map((s) => ({ ...s, speaker: assignment.get(s.id) || s.speaker }));
    session.speakerReviewed = body.confirmReview && session.segments.every((s) => ["student", "teacher", "unknown"].includes(s.speaker));
    await writeStore(store);
    return NextResponse.json({ session });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo guardar hablantes." }, { status: 400 });
  }
}
