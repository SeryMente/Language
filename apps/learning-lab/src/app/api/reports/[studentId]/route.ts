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
    // No se calculan métricas ni curvas hasta que el operador apruebe su definición.
    return NextResponse.json({ student, sessions, analyses, curve: [] });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo generar el reporte." }, { status: 503 });
  }
}
