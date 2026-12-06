// Select relationships only from coobserved, eligible baseline productions.
 // Same exact source hash/session/production/order, comparison context and overlapping interval.
 // Count physical productions once; neither cooccurrence nor a teacher note proves causality.
const SUPPORT=new Set(["fluency","lexicon","grammar","pronunciation","coherence","communicative"]);
const tuple=o=>[o.sourceSha256,o.sessionId,o.productionId,o.order,o.comparisonKey,o.taskClass,o.context,o.modality,o.language,o.help];
const physical=o=>JSON.stringify(tuple(o));
const text=x=>typeof x==="string"&&x.trim().length>0;
export class RelationshipInvalid extends Error{}
const fail=(ok,msg)=>{if(!ok)throw new RelationshipInvalid(msg);};
export function normalizeRelationships(v){
 fail(Array.isArray(v)&&v.length>=1&&v.length<=6,"Selecciona entre una y seis relaciones revisadas.");
 const relationships=v.map(r=>{
  fail(r&&text(r.narrativeCohort)&&r.narrativeCohort.length<=1000&&text(r.supportCohort)&&r.supportCohort.length<=1000&&r.narrativeCohort!==r.supportCohort&&text(r.interpretation)&&r.interpretation.trim().length<=800&&text(r.limitations)&&r.limitations.trim().length<=600,"La relación requiere dos grupos distintos, interpretación docente y límites explícitos.");
  return{narrativeCohort:r.narrativeCohort,supportCohort:r.supportCohort,interpretation:r.interpretation.trim(),limitations:r.limitations.trim()};
 });
 fail(new Set(relationships.map(r=>JSON.stringify([r.narrativeCohort,r.supportCohort]))).size===relationships.length,"Relaciones duplicadas.");
 return relationships;
}
export function narrativeRelationships(input,result){
 const areas=new Map(input.rubric.areas.map(a=>[a.id,a]));
 const trace=new Map(result.trace.observations.filter(x=>x.status==="eligible"&&["success","difficulty"].includes(x.outcome)).map(x=>[x.id,x]));
 const measured=new Set(result.measurements.filter(m=>m.denominator>0&&m.comparison).map(m=>m.cohort));
 const rows=input.observations.filter(o=>(o.phase??"base")==="base"&&trace.has(o.id)&&measured.has(trace.get(o.id).cohort));
 const narratives=rows.filter(o=>areas.get(o.areaId)?.taxonomy==="narrative"),support=rows.filter(o=>SUPPORT.has(areas.get(o.areaId)?.taxonomy));
 const pairs=new Map();
 for(const n of narratives)for(const s of support){
  if(physical(n)!==physical(s)||Math.min(n.endMs,s.endMs)<=Math.max(n.startMs,s.startMs))continue;
  const narrativeCohort=trace.get(n.id).cohort,supportCohort=trace.get(s.id).cohort,key=JSON.stringify([narrativeCohort,supportCohort]);
  const p=pairs.get(key)??{narrativeCohort,supportCohort,narrativeCriterion:areas.get(n.areaId).criterion,supportCriterion:areas.get(s.areaId).criterion,supportTaxonomy:areas.get(s.areaId).taxonomy,productions:new Set()};
  p.productions.add(physical(n));pairs.set(key,p);
 }
 return [...pairs.values()].map(({productions,...p})=>({...p,productionCount:productions.size})).sort((a,b)=>a.narrativeCohort.localeCompare(b.narrativeCohort)||a.supportCohort.localeCompare(b.supportCohort));
}
export function projectRelationships(raw,cohorts,input,result){
 const relationships=normalizeRelationships(raw),available=narrativeRelationships(input,result);
 return relationships.map(r=>{
  fail(cohorts.includes(r.narrativeCohort)&&cohorts.includes(r.supportCohort),"Publica ambos grupos revisados para compartir su relación.");
  const p=available.find(p=>p.narrativeCohort===r.narrativeCohort&&p.supportCohort===r.supportCohort);
  fail(p,"No consta una producción basal coobservada, comparable y atribuida para esta relación.");
  return{narrativeItem:cohorts.indexOf(r.narrativeCohort),supportItem:cohorts.indexOf(r.supportCohort),supportTaxonomy:p.supportTaxonomy,productionCount:p.productionCount,interpretation:r.interpretation,limitations:r.limitations,scope:"reviewed-coobservation-not-causality"};
 });
}
