import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, isOwner } from "@/lib/security";
import { readStore, writeStore } from "@/lib/storage";

const schema = z.object({
  approved: z.literal(true),
  findings: z.array(z.object({
    index: z.number().int().nonnegative(),
    suggested: z.string().max(1000),
    explanation: z.string().min(1).max(2000),
  })).max(200),
  lessonRecommendations: z.array(z.object({
    title: z.string().trim().min(2).max(120),
    description: z.string().trim().min(5).max(1500),
    criterionIds: z.array(z.string().min(1)).max(20),
    successMeasure: z.string().max(500),
  })).min(1).max(20),
});

export async function POST(request: Request, context: { params: Promise<{ sessionId: string }> }) {
  const user = await currentUser();
  if (!isOwner(user)) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  try {
    const body = schema.parse(await request.json());
    const { sessionId } = await context.params;
    const store = await readStore();
    const analysis = store.analyses.find((item) => item.sessionId === sessionId);
    if (!analysis) return NextResponse.json({ error: "Análisis no encontrado." }, { status: 404 });
    const session = store.sessions.find((item) => item.id === sessionId);
    const student = store.students.find((item) => item.id === analysis.studentId);
    if (!session || !student || session.studentId !== student.id) {
      return NextResponse.json({ error: "No se pudo verificar el expediente de la sesión." }, { status: 409 });
    }

    if (!analysis.originalDraft) {
      analysis.originalDraft = {
        findings: analysis.findings.map((finding) => ({ ...finding })),
        lessonRecommendations: analysis.lessonRecommendations.map((lesson) => ({ ...lesson, criterionIds: [...lesson.criterionIds] })),
      };
    }

    const updatedFindings = [...analysis.findings];
    const seen = new Set<number>();
    for (const edit of body.findings) {
      if (seen.has(edit.index) || !updatedFindings[edit.index]) {
        return NextResponse.json({ error: "La revisión contiene un hallazgo duplicado o inexistente." }, { status: 400 });
      }
      seen.add(edit.index);
      const finding = updatedFindings[edit.index];
      const segment = session.segments.find((item) => item.id === finding.segmentId);
      if (!segment || !segment.text.toLowerCase().includes(finding.observed.toLowerCase())) {
        return NextResponse.json({ error: "La cita de un hallazgo ya no coincide con su segmento fuente." }, { status: 409 });
      }
      updatedFindings[edit.index] = { ...finding, suggested: edit.suggested.trim(), explanation: edit.explanation.trim() };
    }
    if (seen.size !== updatedFindings.length) {
      return NextResponse.json({ error: "La revisión debe incluir todos los hallazgos, sin omitir ninguno." }, { status: 400 });
    }

    const allowedCriteria = new Set((analysis.criteriaSnapshot ?? student.criteria).map((criterion) => criterion.id));
    for (const lesson of body.lessonRecommendations) {
      if (lesson.criterionIds.some((id) => !allowedCriteria.has(id))) {
        return NextResponse.json({ error: "La lección contiene un criterio que no pertenece al expediente." }, { status: 400 });
      }
    }

    analysis.findings = updatedFindings;
    analysis.lessonRecommendations = body.lessonRecommendations;
    analysis.reviewed = true;
    analysis.reviewedBy = user.username;
    analysis.reviewedAt = new Date().toISOString();
    await writeStore(store);
    return NextResponse.json({ analysis });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo registrar revisión." }, { status: 400 });
  }
}
