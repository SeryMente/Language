import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { z } from "zod";
import { currentUser, isOwner } from "@/lib/security";
import { download, fileMeta, folders, readStore, writeStore } from "@/lib/storage";
export const maxDuration = 60;
const schema = z.object({
  sessionId: z.string().uuid(), studentId: z.string().uuid(), sequence: z.union([z.literal(1), z.literal(2)]),
  title: z.string(), task: z.string(), comparableGroup: z.string(), recordedAt: z.string(),
  fileId: z.string().min(5), fileName: z.string(), mimeType: z.string(), expectedSize: z.number().int().positive(),
});
export async function POST(request: Request) {
  const user = await currentUser();
  if (!isOwner(user)) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  try {
    const body = schema.parse(await request.json());
    const store = await readStore();
    const student = store.students.find((s) => s.id === body.studentId);
    if (!student) return NextResponse.json({ error: "Estudiante no encontrado." }, { status: 404 });
    const f = await folders();
    const metadata = await fileMeta(body.fileId);
    if (!metadata.parents?.includes(f.audio.id) || Number(metadata.size || 0) !== body.expectedSize) return NextResponse.json({ error: "Drive no confirma carpeta privada y tamaño esperado." }, { status: 409 });
    const bytes = await download(body.fileId);
    if (bytes.length !== body.expectedSize) return NextResponse.json({ error: "El tamaño descargado no coincide." }, { status: 409 });
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const session = {
      id: body.sessionId, studentId: body.studentId, sequence: body.sequence,
      title: body.title, task: body.task, comparableGroup: body.comparableGroup,
      recordedAt: body.recordedAt, fileId: metadata.id, fileName: body.fileName,
      mimeType: body.mimeType, sizeBytes: body.expectedSize, sha256,
      status: "uploaded" as const, segments: [], transcriptText: "", transcriptLanguage: null,
      speakerReviewed: false, transcriptionModel: null, analysisId: null,
    };
    store.sessions.push(session);
    await writeStore(store);
    return NextResponse.json({ session });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo verificar y registrar el audio." }, { status: 400 });
  }
}
