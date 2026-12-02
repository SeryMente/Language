export type Speaker = "student" | "teacher" | "unknown";
export type Criterion = { id: string; title: string; definition: string; priority: string; unit: string };
export type Student = {
  id: string; name: string; username: string; targetLanguage: string; nativeLanguage: string;
  selfAssessedLevel: string; purpose: string; objectives: string[]; interests: string[];
  criteria: Criterion[];
  consent: { recording: boolean; storage: boolean; externalProcessing: boolean; noticeVersion: string; acceptedAt: string | null };
  createdAt: string; updatedAt: string;
};
export type Segment = { id: string; start: number; end: number; text: string; speaker: Speaker };
export type Session = {
  id: string; studentId: string; sequence: 1 | 2; title: string; task: string;
  comparableGroup: string; recordedAt: string; fileId: string; fileName: string;
  mimeType: string; sizeBytes: number; sha256: string;
  status: "uploaded" | "transcribed" | "analyzed";
  segments: Segment[]; transcriptText: string; transcriptLanguage: string | null;
  speakerReviewed: boolean; transcriptionModel: string | null; analysisId: string | null;
};
export type Finding = { criterionId: string; segmentId: string; observed: string; suggested: string; explanation: string; timestamp: number };
export type Metric = { criterionId: string; title: string; errors: number; opportunities: number; rate: number | null; unit: string };
export type LessonRecommendation = { title: string; description: string; criterionIds: string[]; successMeasure: string };
export type Analysis = {
  id: string; studentId: string; sessionId: string; createdAt: string; model: string;
  summary: string; findings: Finding[]; metrics: Metric[]; strengths: string[];
  lessonRecommendations: LessonRecommendation[];
  originalDraft?: { findings: Finding[]; lessonRecommendations: LessonRecommendation[] };
  wordCount: number; activeSpeechSeconds: number; wordsPerMinute: number | null; reviewed: boolean;
  reviewedBy: string | null; reviewedAt: string | null;
};
export type Store = {
  version: 1; updatedAt: string; students: Student[]; sessions: Session[]; analyses: Analysis[];
  auth: { username: string; passwordHash: string; forcePasswordChange: boolean } | null;
};
export function emptyStore(): Store {
  return { version: 1, updatedAt: new Date().toISOString(), students: [], sessions: [], analyses: [], auth: null };
}
