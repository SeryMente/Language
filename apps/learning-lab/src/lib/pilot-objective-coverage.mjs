// Owner-only read model from the same authoritative D02 snapshot. Counts of
// records are not scores; measured groups remain separate by comparison cohort.
import {VERSION} from "./motor-d02.mjs";
const ids=rows=>JSON.stringify(rows.map(x=>x.id).sort());
const sourceOK=(o,sources)=>sources.some(s=>s.id===o.sourceId&&s.sha256===o.sourceSha256&&s.sessionId===o.sessionId&&s.kind!=="derivative"&&o.startMs>=0&&o.endMs<=s.durationMs);
export function objectiveCoverage({goal,rubric,observations=[],interventions=[],runs=[],sources=[],reviewedFindings=[],staleFindingObservations=[]}){
 if(!goal)return null;
 const activeRun=runs.filter(r=>r.request.goalId===goal.id&&r.request.rubricId===rubric?.id).at(-1);
 const invalidSource=observations.some(o=>!sourceOK(o.payload,sources));
 const canCalculate=Boolean(rubric)&&!invalidSource&&!staleFindingObservations.length;
 let status=!rubric?"no-rubric":!canCalculate?"blocked":!activeRun?"no-run":"needs-run";
 const input=activeRun?.payload.input;
 if(canCalculate&&activeRun&&activeRun.payload.engine===VERSION&&ids(observations)===ids(input.observations)&&ids(interventions)===ids(input.interventions)&&input.observations.every(o=>sourceOK(o,sources)&&input.sources.some(old=>old.id===o.sourceId&&sources.some(s=>s.id===old.id&&s.durationMs===old.durationMs&&s.kind===old.kind&&s.sessionId===old.sessionId&&s.sha256===old.sha256))))status="ready";
 const areas=rubric?.payload.areas??[];
 const items=goal.objectives.map((_,goalIndex)=>({goalIndex,areas:areas.filter(a=>a.goalIndex===goalIndex).map(a=>({
  criterion:a.criterion,
  observations:observations.filter(o=>o.payload.areaId===a.id).length,
  findings:reviewedFindings.filter(f=>f.criterionId===a.id).length,
  groups:status==="ready"?activeRun.payload.result.measurements.filter(m=>m.areaId===a.id&&m.comparison).map(m=>({taskClass:m.comparison.taskClass,context:m.comparison.context,modality:m.comparison.modality,language:m.comparison.language,help:m.comparison.help,successes:m.successes,difficulties:m.difficulties,denominator:m.denominator,insufficient:m.insufficient,excluded:m.excluded})):[]
 }))}));
 return{goalId:goal.id,rubricVersion:rubric?.payload.version??null,status,canCalculate,issues:[...(invalidSource?["source-unavailable"]:[]),...(staleFindingObservations.length?["linguistic-review-superseded"]:[])],items};
}
