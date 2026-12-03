import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, isOwner } from "@/lib/security";
import { readStore, writeStore, newId } from "@/lib/storage";
import type { Student } from "@/lib/domain"; import { versionCriteria } from "@/lib/criteria-core";
const criterion = z.object({ id: z.string().min(1), title: z.string().min(2).max(100), definition: z.string().min(3).max(1000), priority: z.string().trim().min(1).max(100), unit: z.string().min(2).max(100), provenance: z.string().max(2000).optional(), measurement: z.object({ kind: z.enum(["reviewed_opportunities","timed_sample","rubric"]), evidence: z.enum(["transcript","audio","teacher"]), numerator: z.string().min(1).max(500), denominator: z.string().min(1).max(500), comparability: z.string().min(1).max(1000), count: z.enum(["correct","error"]).optional() }).refine(m => m.kind !== "reviewed_opportunities" || Boolean(m.count), "El conteo debe estar definido.").optional() });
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
    if (!body.consent.storage) {
      return NextResponse.json({ error: "Se requiere consentimiento explícito para guardar el expediente en almacenamiento privado." }, { status: 400 });
    }
    const store = await readStore();
    const id = body.id || newId();
    const existing = store.students.find((s) => s.id === id);
    const student: Student = {
      ...body, ...versionCriteria(existing?.criteria ?? [], existing?.criterionHistory ?? [], body.criteria), id,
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
