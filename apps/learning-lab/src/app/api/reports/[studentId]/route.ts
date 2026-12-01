import { NextResponse } from "next/server";
import { currentUser, isOwner } from "@/lib/security";
import { readStore } from "@/lib/storage";
export async function GET(_request: Request, context: { params: Promise<{ studentId: string }> }) {
  const user = await currentUser(); if (!isOwner(user)) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  try {
    const { studentId } = await context.params;
    const store = await readStore();
    const student = store.students.find((s) => s.id === studentId);
    if (!student) return NextResponse.json({ error: "Estudiante no encontrado." }, { status: 404 });
    const sessions = store.sessions.filter((s) => s.studentId === studentId);
    const analyses = store.analyses.filter((a) => a.studentId === studentId);
    const curve = student.criteria.map((criterion) => {
      const points = analyses.filter((a) => a.reviewed).flatMap((analysis) => {
        const session = sessions.find((s) => s.id === analysis.sessionId);
        const metric = analysis.metrics.find((m) => m.criterionId === criterion.id);
        if (!session || !metric || metric.rate === null || metric.opportunities === 0) return [];
        return [{ sequence: session.sequence, group: session.comparableGroup, rate: metric.rate, errors: metric.errors, opportunities: metric.opportunities }];
      }).sort((a, b) => a.sequence - b.sequence);
      return { criterionId: criterion.id, title: criterion.title, unit: "errores / oportunidades verificadas", points, comparable: points.length >= 2 && new Set(points.map((p) => p.group)).size === 1 };
    });
    return NextResponse.json({ student, sessions, analyses, curve });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo generar el reporte." }, { status: 503 });
  }
}
