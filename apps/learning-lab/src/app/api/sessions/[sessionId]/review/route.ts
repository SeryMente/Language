import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, isOwner } from "@/lib/security";
import { readStore, writeStore } from "@/lib/storage";
export async function POST(request: Request, context: { params: Promise<{ sessionId: string }> }) {
  const user = await currentUser(); if (!isOwner(user)) return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  try {
    z.object({ approved: z.literal(true) }).parse(await request.json());
    const { sessionId } = await context.params;
    const store = await readStore();
    const analysis = store.analyses.find((a) => a.sessionId === sessionId);
    if (!analysis) return NextResponse.json({ error: "Análisis no encontrado." }, { status: 404 });
    analysis.reviewed = true; analysis.reviewedBy = user.username; analysis.reviewedAt = new Date().toISOString();
    await writeStore(store);
    return NextResponse.json({ analysis });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "No se pudo registrar revisión." }, { status: 400 });
  }
}
