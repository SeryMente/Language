import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, isOwner } from "@/lib/security";
import { readStore, writeStore, newId } from "@/lib/storage";
import type { Student } from "@/lib/domain";
const criterion = z.object({ id: z.string().min(1), title: z.string().min(2).max(100), definition: z.string().min(3).max(1000), priority: z.number().min(1).max(5), unit: z.string().min(2).max(100) });
const schema = z.object({
  id: z.string().uuid().optional(), name: z.string().min(2).max(100),
  targetLanguage: z.string().min(2).max(60), nativeLanguage: z.string().min(2).max(60),
  selfAssessedLevel: z.string().min(1).max(50), purpose: z.string().max(700),
  objectives: z.array(z.string().min(2).max(300)).max(15), interests: z.array(z.string().min(1).max(100)).max(30),
  criteria: z.array(criterion).min(1).max(20),
  consent: z.object({ recording: z.boolean(), storage: z.boolean(), externalProcessing: z.boolean(), acceptedAt: z.string().nullable(), noticeVersion: z.string() }),
});
export async function GET() {
  const user = await currentUser();
  if (!isOwner(user)) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  try {
    const store = await readStore();
    return NextResponse.json({ students: store.students, sessions: store.sessions, analyses: store.analyses });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo leer Google Drive." }, { status: 503 });
  }
}
export async function POST(request: Request) {
  const user = await currentUser();
  if (!isOwner(user)) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  try {
    const body = schema.parse(await request.json());
    if (!body.consent.recording || !body.consent.storage || !body.consent.externalProcessing) {
      return NextResponse.json({ error: "Se requiere registrar consentimiento explícito para grabación, almacenamiento y procesamiento externo." }, { status: 400 });
    }
    const store = await readStore();
    const id = body.id || newId();
    const existing = store.students.find((s) => s.id === id);
    const student: Student = {
      ...body, id,
      username: body.name.toLowerCase().replace(/[^a-z0-9]+/g, ".").replace(/^\\.|\\.$/g, ""),
      consent: { ...body.consent, acceptedAt: body.consent.acceptedAt || new Date().toISOString() },
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    store.students = existing ? store.students.map((s) => s.id === id ? student : s) : [...store.students, student];
    await writeStore(store);
    return NextResponse.json({ student });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo guardar el perfil." }, { status: 400 });
  }
}
