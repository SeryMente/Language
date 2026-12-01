import { createHash } from "node:crypto";
import type { Criterion, Segment } from "./domain";
export const WHISPER_MODEL = "whisper-large-v3";
export const ANALYSIS_MODEL = "openai/gpt-oss-120b";
function secret() { const value = process.env.GROQ_API_KEY; if (!value) throw new Error("GROQ_API_KEY no está configurada"); return value; }
export async function transcribe(audio: Buffer, filename: string, mimeType: string) {
  const limit = Number(process.env.GROQ_MAX_AUDIO_BYTES || 25 * 1024 * 1024);
  if (audio.length > limit) throw new Error("Audio supera el límite configurado de " + Math.round(limit / 1024 / 1024) + " MB; no se envió a Groq");
  const form = new FormData();
  form.append("file", new File([new Uint8Array(audio)], filename, { type: mimeType }));
  form.append("model", WHISPER_MODEL); form.append("response_format", "verbose_json"); form.append("timestamp_granularities[]", "segment");
  if (process.env.GROQ_TRANSCRIPTION_LANGUAGE) form.append("language", process.env.GROQ_TRANSCRIPTION_LANGUAGE);
  const res = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", { method: "POST", headers: { Authorization: "Bearer " + secret() }, body: form, cache: "no-store" });
  if (!res.ok) throw new Error("Groq Whisper (" + res.status + "): " + (await res.text()).slice(0, 220));
  return await res.json() as { text?: string; language?: string; segments?: Array<{ start?: number; end?: number; text?: string }> };
}
const schema = {
  type: "object",
  properties: {
    summary: { type: "string" },
    strengths: { type: "array", items: { type: "string" } },
    findings: { type: "array", items: { type: "object", properties: {
      criterion_id: { type: "string" }, segment_id: { type: "string" }, observed: { type: "string" },
      suggested: { type: "string" }, status: { type: "string", enum: ["error", "correct", "uncertain"] },
      explanation: { type: "string" }, timestamp: { type: "number" },
    }, required: ["criterion_id", "segment_id", "observed", "suggested", "status", "explanation", "timestamp"], additionalProperties: false } },
    lesson_recommendations: { type: "array", items: { type: "object", properties: {
      title: { type: "string" }, description: { type: "string" }, criterion_ids: { type: "array", items: { type: "string" } }, success_measure: { type: "string" },
    }, required: ["title", "description", "criterion_ids", "success_measure"], additionalProperties: false } },
  },
  required: ["summary", "strengths", "findings", "lesson_recommendations"], additionalProperties: false,
};
export async function analyze(input: { objectives: string[]; interests: string[]; criteria: Criterion[]; segments: Segment[]; task: string }) {
  const student = input.segments.filter((s) => s.speaker === "student");
  if (!student.length) throw new Error("No hay intervenciones atribuidas al estudiante");
  const system = "Actúas como analista de adquisición de inglés. Analiza únicamente las intervenciones del estudiante y los criterios entregados. No inventes frases, errores, oportunidades, timestamps ni IDs. Cada hallazgo debe citar un segmento y texto literal contenido en él. Distingue error, uso correcto e incertidumbre. No evalúes pronunciación o acento desde texto. No infieras MCER ni progreso longitudinal desde una sesión. Los pesos solo ordenan prioridades; no crean una puntuación objetiva única. Si hay poca evidencia, indícalo y no fuerces hallazgos. Devuelve únicamente JSON válido.";
  const prompt = {
    objectives: input.objectives, interests: input.interests, task: input.task, criteria: input.criteria,
    utterances: student.map((s) => ({ segment_id: s.id, start: s.start, end: s.end, text: s.text })),
  };
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST", headers: { Authorization: "Bearer " + secret(), "Content-Type": "application/json" },
    body: JSON.stringify({
      model: ANALYSIS_MODEL, messages: [{ role: "system", content: system }, { role: "user", content: JSON.stringify(prompt) }],
      response_format: { type: "json_schema", json_schema: { name: "learning_lab_analysis", strict: true, schema } },
    }), cache: "no-store",
  });
  if (!res.ok) throw new Error("Groq análisis (" + res.status + "): " + (await res.text()).slice(0, 220));
  const payload = await res.json() as { choices?: Array<{ message?: { content?: string } }> };
  const value = payload.choices?.[0]?.message?.content; if (!value) throw new Error("Respuesta Groq vacía");
  return JSON.parse(value) as {
    summary: string; strengths: string[];
    findings: Array<{ criterion_id: string; segment_id: string; observed: string; suggested: string; status: "error" | "correct" | "uncertain"; explanation: string; timestamp: number }>;
    lesson_recommendations: Array<{ title: string; description: string; criterion_ids: string[]; success_measure: string }>;
  };
}
export function calculateMetrics(segments: Segment[]) {
  const utterances = segments.filter((s) => s.speaker === "student");
  const words = utterances.flatMap((s) => s.text.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) ?? []);
  const active = utterances.reduce((sum, s) => sum + Math.max(0, s.end - s.start), 0);
  return { wordCount: words.length, activeSpeechSeconds: Number(active.toFixed(2)), wordsPerMinute: active > 0 ? Number((words.length * 60 / active).toFixed(2)) : null };
}
export function buildAnalysis(studentId: string, sessionId: string, criteria: Criterion[], segments: Segment[], result: Awaited<ReturnType<typeof analyze>>) {
  const studentSegments = new Map(segments.filter((s) => s.speaker === "student").map((s) => [s.id, s]));
  const criterionIds = new Set(criteria.map((c) => c.id));
  const findings = result.findings.flatMap((item) => {
    const segment = studentSegments.get(item.segment_id);
    if (!segment || !criterionIds.has(item.criterion_id) || !item.observed.trim() || !segment.text.toLowerCase().includes(item.observed.toLowerCase())) return [];
    return [{ criterionId: item.criterion_id, segmentId: item.segment_id, observed: item.observed, suggested: item.suggested, status: item.status, explanation: item.explanation, timestamp: Math.max(segment.start, Math.min(segment.end, item.timestamp)) }];
  });
  const metrics = criteria.map((criterion) => {
    const opportunities = findings.filter((f) => f.criterionId === criterion.id && f.status !== "uncertain");
    const errors = opportunities.filter((f) => f.status === "error").length;
    return { criterionId: criterion.id, title: criterion.title, errors, opportunities: opportunities.length, rate: opportunities.length ? Number((errors / opportunities.length).toFixed(4)) : null, unit: "errores / oportunidades verificadas" };
  });
  return {
    id: createHash("sha256").update(sessionId + Date.now().toString()).digest("hex"),
    studentId, sessionId, createdAt: new Date().toISOString(), model: ANALYSIS_MODEL,
    summary: result.summary, findings, metrics, strengths: result.strengths,
    lessonRecommendations: result.lesson_recommendations.map((r) => ({ title: r.title, description: r.description, criterionIds: r.criterion_ids.filter((id) => criterionIds.has(id)), successMeasure: r.success_measure })),
    ...calculateMetrics(Array.from(studentSegments.values())),
    reviewed: false, reviewedBy: null, reviewedAt: null,
  };
}
