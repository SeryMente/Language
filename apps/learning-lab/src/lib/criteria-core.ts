import type { Criterion, CriterionMeasurement, Segment } from "./domain";

function copy(c: Criterion, revision = c.revision ?? 1): Criterion {
  const m = c.measurement;
  return { id: c.id, title: c.title, definition: c.definition, priority: c.priority, unit: c.unit, revision, ...(c.provenance !== undefined ? { provenance: c.provenance } : {}), ...(m ? { measurement: { kind: m.kind, evidence: m.evidence, numerator: m.numerator, denominator: m.denominator, comparability: m.comparability, ...(m.count ? { count: m.count } : {}) } } : {}) };
}
export function snapshotCriteria(criteria: Criterion[]) {
  if (new Set(criteria.map(c => c.id)).size !== criteria.length) throw new Error("Identificadores de criterio duplicados.");
  return criteria.map(c => copy(c));
}
function same(a: Criterion, b: Criterion) { return JSON.stringify(copy(a, 1)) === JSON.stringify(copy(b, 1)); }
export function versionCriteria(previous: Criterion[], history: Criterion[], proposed: Criterion[]) {
  const records = new Map<string, Criterion>();
  const latest = new Map<string, Criterion>();
  const remember = (input: Criterion) => {
    const c = copy(input);
    const key = JSON.stringify([c.id, c.revision]);
    const old = records.get(key);
    if (old && !same(old, c)) throw new Error("Historial de criterios inconsistente.");
    records.set(key, c);
    const last = latest.get(c.id);
    if (!last || (c.revision ?? 1) > (last.revision ?? 1)) latest.set(c.id, c);
  };
  snapshotCriteria(previous).forEach(remember);
  history.forEach(remember);
  const criteria = snapshotCriteria(proposed).map(input => {
    const old = latest.get(input.id);
    const candidate = copy({ ...input, provenance: input.provenance ?? old?.provenance, measurement: input.measurement ?? old?.measurement }, 1);
    const result = old && same(old, candidate) ? copy(old) : copy(candidate, old ? (old.revision ?? 1) + 1 : 1);
    remember(result);
    return result;
  });
  return { criteria, criterionHistory: [...records.values()] };
}
export type ReviewedOpportunity = {
  id: string; criterionId: string; criterionRevision: number; segmentId: string;
  startChar: number; endChar: number; quote: string;
  outcome: "correct" | "error" | "unassessable"; reviewedBy: string;
};
export function measureReviewedOpportunities(input: {
  criterion: Criterion; sessionId: string; comparableGroup: string;
  speakerReviewed: boolean; coverageComplete: boolean; coverageReviewedBy: string;
  segments: Segment[]; opportunities: ReviewedOpportunity[];
}) {
  const { criterion, segments, opportunities } = input;
  const revision = criterion.revision ?? 1;
  const base = { criterionId: criterion.id, criterionRevision: revision, sessionId: input.sessionId, comparableGroup: input.comparableGroup, numerator: null as number | null, denominator: null as number | null, rate: null as number | null, unassessable: null as number | null };
  const m = criterion.measurement;
  if (!m || m.kind !== "reviewed_opportunities" || m.evidence !== "transcript" || !m.count) return { ...base, status: "not-configured" as const };
  if (!input.sessionId.trim() || !input.comparableGroup.trim() || !input.speakerReviewed || !input.coverageComplete || !input.coverageReviewedBy.trim()) return { ...base, status: "insufficient-evidence" as const };
  const byId = new Map(segments.map(s => [s.id, s]));
  if (byId.size !== segments.length) throw new Error("Segmentos duplicados.");
  const ids = new Set<string>(), spans = new Set<string>();
  let correct = 0, error = 0, unassessable = 0;
  for (const o of opportunities) {
    const segment = byId.get(o.segmentId);
    const span = JSON.stringify([o.segmentId, o.startChar, o.endChar]);
    if (!o.id.trim() || ids.has(o.id) || spans.has(span) || o.criterionId !== criterion.id || o.criterionRevision !== revision || !o.reviewedBy.trim() || !segment || segment.speaker !== "student" || !Number.isSafeInteger(o.startChar) || !Number.isSafeInteger(o.endChar) || o.startChar < 0 || o.endChar <= o.startChar || o.endChar > segment.text.length || !o.quote.trim() || segment.text.slice(o.startChar, o.endChar) !== o.quote) throw new Error("Oportunidad sin evidencia revisada válida o duplicada.");
    ids.add(o.id); spans.add(span);
    if (o.outcome === "correct") correct++;
    else if (o.outcome === "error") error++;
    else if (o.outcome === "unassessable") unassessable++;
    else throw new Error("Resultado de oportunidad inválido.");
  }
  const denominator = correct + error;
  const numerator = m.count === "correct" ? correct : error;
  return { ...base, numerator, denominator, rate: denominator ? numerator / denominator : null, unassessable, status: denominator ? "measured" as const : "insufficient-evidence" as const };
}

const source = "Propuesta técnica ABDF; pendiente de confirmación docente-estudiante.";
const proposal = (title: string, definition: string, unit: string, measurement: CriterionMeasurement): Omit<Criterion, "id"> => ({ title, definition, unit, priority: "Por definir", provenance: source, measurement });
const opportunities = (numerator: string, denominator: string, comparability: string): CriterionMeasurement => ({ kind: "reviewed_opportunities", evidence: "transcript", count: "correct", numerator, denominator, comparability });
export const CRITERION_PROPOSALS = [
  { key: "grammar", criterion: proposal("Control gramatical", "Uso adecuado de la estructura objetivo en sus contextos elegibles.", "Oportunidad gramatical", opportunities("Oportunidades resueltas correctamente", "Todas las oportunidades elegibles y revisadas", "Misma estructura, tipo de tarea y reglas de inclusión.")) },
  { key: "vocabulary", criterion: proposal("Precisión léxica", "Elección de palabras adecuada al significado y contexto comunicativo.", "Oportunidad léxica", opportunities("Elecciones adecuadas", "Oportunidades léxicas previamente delimitadas y revisadas", "Mismo objetivo léxico, tarea y criterios de adecuación.")) },
  { key: "fluency", criterion: proposal("Fluidez oral", "Continuidad del habla, pausas y producción durante una muestra delimitada.", "Palabras por minuto de habla del estudiante", { kind: "timed_sample", evidence: "audio", numerator: "Palabras inteligibles del estudiante", denominator: "Minutos de habla atribuida al estudiante", comparability: "Misma clase de tarea, tiempos de inclusión y política de pausas." }) },
  { key: "discourse", criterion: proposal("Organización del discurso", "Secuencia, conexiones y coherencia de ideas en una tarea discursiva.", "Tarea discursiva revisada", { kind: "rubric", evidence: "teacher", numerator: "Pendiente de definir en rúbrica", denominator: "Tareas comparables con rúbrica acordada", comparability: "Misma consigna, exigencia comunicativa y rúbrica." }) },
  { key: "comprehension", criterion: proposal("Comprensión y respuesta", "Respuestas pertinentes a preguntas o instrucciones verificables.", "Oportunidad de respuesta", opportunities("Respuestas que cumplen la consigna", "Preguntas o instrucciones elegibles revisadas", "Consignas de dificultad y formato equivalentes.")) },
  { key: "interaction", criterion: proposal("Interacción y objetivo comunicativo", "Participación y cumplimiento del objetivo acordado.", "Tarea interactiva revisada", { kind: "rubric", evidence: "teacher", numerator: "Pendiente de definir en rúbrica", denominator: "Tareas revisadas bajo la misma rúbrica", comparability: "Mismo tipo de interacción y objetivo comunicativo." }) },
  { key: "pronunciation", criterion: proposal("Inteligibilidad oral", "Comprensibilidad de la producción oral; no inferir pronunciación desde texto.", "Muestra de audio revisada", { kind: "rubric", evidence: "audio", numerator: "Pendiente de definir en rúbrica", denominator: "Muestras de audio comparables y revisadas", comparability: "Misma rúbrica, calidad de audio y tipo de muestra." }) },
] as const;
