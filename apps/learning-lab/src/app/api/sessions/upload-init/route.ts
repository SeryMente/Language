import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, isOwner } from "@/lib/security";
import { createUpload, readStore, signUpload } from "@/lib/storage";
const schema = z.object({
  studentId: z.string().uuid(), sequence: z.union([z.literal(1), z.literal(2)]),
  title: z.string().min(2).max(100), task: z.string().min(2).max(500),
  comparableGroup: z.string().min(2).max(100), recordedAt: z.string(),
  fileName: z.string().min(1).max(240), mimeType: z.string().startsWith("audio/"), sizeBytes: z.number().int().positive(),
});
export async function POST(request: Request) {
  const user = await currentUser();
  if (!isOwner(user)) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  try {
    const body = schema.parse(await request.json());
    const max = Number(process.env.MAX_AUDIO_UPLOAD_BYTES || 25 * 1024 * 1024);
    if (body.sizeBytes > max) return NextResponse.json({ error: "El audio supera el máximo configurado de " + Math.round(max / 1024 / 1024) + " MB." }, { status: 413 });
    const store = await readStore();
    const student = store.students.find((s) => s.id === body.studentId);
    if (!student) return NextResponse.json({ error: "Estudiante no encontrado." }, { status: 404 });
    if (!student.consent.recording || !student.consent.storage || !student.consent.externalProcessing) return NextResponse.json({ error: "No existe consentimiento para esta operación." }, { status: 403 });
    if (store.sessions.some((s) => s.studentId === body.studentId && s.sequence === body.sequence)) return NextResponse.json({ error: "Ya existe esa sesión. No se reemplazan originales." }, { status: 409 });
    const name = "student-" + body.studentId + "-session-" + body.sequence + "-" + body.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const upload = await createUpload(name, body.mimeType, body.sizeBytes);
    return NextResponse.json({
      uploadToken: signUpload(upload.location, body.sizeBytes, body.mimeType),
      sessionId: crypto.randomUUID(),
      expectedSize: body.sizeBytes,
      chunkBytes: 4 * 1024 * 1024,
      session: body,
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo preparar la carga." }, { status: 400 });
  }
}
