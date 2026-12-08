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

/** Compare reviewed counts within one already-published cohort; never pool cohorts.
 * This is a presentation projection, not a new scoring algorithm or persisted cut.
 */
export function compareLongitudinalSeries(series,baseline){
 const phases=["base","new","followup"],counts=Object.fromEntries(phases.map(phase=>[phase,{phase,successes:0,difficulties:0,denominator:0}])),keys=new Set();
 const safe=n=>Number.isSafeInteger(n)&&n>=0;
 const validCounts=p=>p&&[p.successes,p.difficulties,p.denominator].every(safe)&&p.denominator>0&&p.successes+p.difficulties===p.denominator;
 if(!Array.isArray(series)||!validCounts(baseline))return null;
 for(const point of series){
  if(!point||!phases.includes(point.phase)||!safe(point.order)||!validCounts(point))return null;
  const key=JSON.stringify([point.phase,point.order]);if(keys.has(key))return null;keys.add(key);
  const target=counts[point.phase];for(const k of ["successes","difficulties","denominator"]){target[k]+=point[k];if(!safe(target[k]))return null;}
 }
 const base=counts.base;
 if(["successes","difficulties","denominator"].some(k=>base[k]!==baseline[k]))return null;
 // Each phase is descriptive; different opportunity counts are explicitly retained.
 // Use exact integer cross products before converting to rates.
 const reference=base.successes/base.denominator;
 const items=phases.map(phase=>{
  const p=counts[phase];if(!p.denominator)return {...p,rate:null,deltaPoints:null,relativePercent:null,direction:"insufficient"};
  const rate=p.successes/p.denominator;
  if(phase==="base")return {...p,rate,deltaPoints:null,relativePercent:null,direction:"baseline"};
  const diff=BigInt(p.successes)*BigInt(base.denominator)-BigInt(base.successes)*BigInt(p.denominator);
  const deltaPoints=100*Number(diff)/Number(BigInt(p.denominator)*BigInt(base.denominator));
  const relativePercent=base.successes===0?null:100*Number(diff)/Number(BigInt(p.denominator)*BigInt(base.successes));
  return {...p,rate,deltaPoints,relativePercent,direction:diff>BigInt(0)?"increase":diff<BigInt(0)?"decrease":"unchanged"};
 });
 return {baselineRate:reference,items};
}
