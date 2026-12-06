// Longitudinal comparison over the same immutable objective, rubric and comparison cohort.
// The chronology is an ordinal from reviewed evidence, not an invented calendar date.
export function longitudinalEvidence(input,result,cohort){
 const measurement=result.measurements.find(m=>m.cohort===cohort);
 if(!measurement?.comparison)return [];
 const eligible=new Map(result.trace.observations.filter(o=>o.status==="eligible"&&o.cohort===cohort).map(o=>[o.id,o]));
 const allowed=new Set(result.trace.transitions.filter(t=>t.cohort===cohort&&["success","failure"].includes(t.status)).map(t=>t.productionId));
 const points=new Map();
 for(const o of input.observations){
  const d=eligible.get(o.id);
  if(!d||!["success","difficulty"].includes(d.outcome))continue;
  if(o.phase!=="base"&&!allowed.has(o.productionId))continue;
  const k=JSON.stringify([o.order,o.phase]);
  const p=points.get(k)||{order:o.order,phase:o.phase,successes:0,difficulties:0,denominator:0};
  if(d.outcome==="success")p.successes++;else p.difficulties++;
  p.denominator++;points.set(k,p);
 }
 const series=[...points.values()].sort((a,b)=>a.order-b.order||a.phase.localeCompare(b.phase));
 const baseline=series.filter(p=>p.phase==="base").reduce((n,p)=>n+p.denominator,0);
 const successes=series.filter(p=>p.phase==="base").reduce((n,p)=>n+p.successes,0);
 if(baseline!==measurement.denominator||successes!==measurement.successes)throw new Error("La serie no conserva el denominador de la línea base.");
 return series;
}
