// Only accepted current linguistic findings can be explicitly linked to an observation.
// A finding is qualitative provenance, never an outcome, score or evidence of independence.
export function reviewedFindings({language=[],sources=[],rubric}){
 if(!rubric)return [];
 const byId=new Map(language.map(e=>[e.id,e])),latest=new Map();
 for(const e of language)if(e.request.kind==="language-review")latest.set(e.request.resultId,e.id);
 const result=[];
 for(const e of language){
  const p=e.payload;
  if(e.request.kind!=="language-review"||e.request.operation!=="analyze"||p.status!=="teacher-reviewed"||p.rubricId!==rubric.id||latest.get(e.request.resultId)!==e.id)continue;
  const t=byId.get(p.reviewId);
  if(!t||t.request.kind!=="language-review"||t.request.operation!=="transcribe"||t.payload.status!=="teacher-reviewed"||latest.get(t.request.resultId)!==t.id)continue;
  const s=sources.find(s=>["formal-original","practice-original"].includes(s.kind)&&s.id===p.source?.id&&s.sha256===p.source.sha256&&s.sessionId===p.source.sessionId&&s.durationMs===p.source.durationMs);
  if(!s||t.payload.source.id!==s.id||t.payload.source.sha256!==s.sha256)continue;
  for(const f of p.findings??[]){
   const segment=t.payload.segments.find(x=>x.id===f.segmentId);
   if(!segment||segment.speaker!=="student"||!segment.text.includes(f.observed)||f.timeMs<segment.startMs||f.timeMs>segment.endMs||!rubric.payload.areas.some(a=>a.id===f.criterionId))continue;
   result.push({analysisReviewId:e.id,findingId:f.id,transcriptionReviewId:t.id,segmentId:segment.id,sourceId:s.id,sourceSha256:s.sha256,sessionId:s.sessionId,rubricId:rubric.id,criterionId:f.criterionId,segmentStartMs:segment.startMs,segmentEndMs:segment.endMs,findingTimeMs:f.timeMs,observed:f.observed});
  }
 }
 return result;
}
export function matchingFinding(findings,reference){
 return findings.find(f=>f.analysisReviewId===reference?.analysisReviewId&&f.findingId===reference?.findingId);
}
export function staleFindingObservations(observations,findings){
 return observations.filter(o=>o.payload.languageEvidence&&JSON.stringify(matchingFinding(findings,o.payload.languageEvidence))!==JSON.stringify(o.payload.languageEvidence)).map(o=>o.id);
}
