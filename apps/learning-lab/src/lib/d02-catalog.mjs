// LAN-51/52/53: a read projection of verified D02 evidence, not a diagnosis or a new store.
// Historical labels are versioned independently of future editable taxonomies.
export const CATALOG_VERSION="abdf-catalog-v1";
export const CATALOG_LABELS_V1=Object.freeze({
 fluency:"Fluidez",lexicon:"Vocabulario y precisión léxica",grammar:"Gramática y conjugación",
 pronunciation:"Pronunciación e inteligibilidad",coherence:"Coherencia y cohesión",
 narrative:"Capacidad narrativa",communicative:"Competencia comunicativa"
});
const label=key=>Object.hasOwn(CATALOG_LABELS_V1,key)?CATALOG_LABELS_V1[key]:null;
export function lastCatalogPublication(chain){
 let latest=null;
 for(const e of chain){if(e.request.kind==="publication")latest=e;else if(e.request.kind==="withdraw-publication"&&latest?.request.kind==="publication"&&e.request.baseId===latest.id)latest=e;}
 return latest;
}
// Call only after the publication ledger has been replayed and checked.
// No private notes, source ids, run ids, evidence values or current draft enter this view.
export function frozenCatalog(publication,issues=[]){
 if(!publication||publication.request.kind!=="publication")return {status:"empty"};
 if(publication.actor!=="owner"||publication.payload.status!=="published-teacher-reviewed"||!Number.isFinite(Date.parse(publication.createdAt)))throw Error("Publicación de categorías no acreditada.");
 const p=publication.payload,base={format:CATALOG_VERSION,version:publication.id,author:"owner",createdAt:publication.createdAt,goalVersion:p.goalVersion,rubricVersion:p.rubricVersion};
 if(issues.length)return {status:"review-required",...base};
 return {status:"published",...base,items:p.items.map((item,ordinal)=>({
  ordinal,criterion:item.criterion,category:label(item.taxonomy)?item.taxonomy:null,label:label(item.taxonomy),
  comparison:{taskClass:item.comparison.taskClass,context:item.comparison.context,modality:item.comparison.modality,language:item.comparison.language,help:item.comparison.help}
 }))};
}
// Owner-only cut. A new original or observation that has not been reviewed does
// not become an automatic diagnosis. Preserve all comparable groups separately.
export function ownerCatalogCut(student,state){
 const active=state.runs.filter(r=>r.request.goalId===state.goal?.id&&r.request.rubricId===state.rubric?.id).at(-1);
 const ready=state.objectiveCoverage?.status==="ready"&&active;
 const reviewed=new Set(ready?active.payload.input.observations.map(o=>o.sourceId):[]);
 const pendingSources=state.sources.filter(s=>!reviewed.has(s.id)).length+
  state.practiceSamples.filter(s=>!s.registered).length;
 const rows=[];
 if(ready){
  const {input,result}=active.payload;
  for(const measurement of result.measurements){
   if(!measurement.comparison||measurement.denominator<=0)continue;
   const area=input.rubric.areas.find(a=>a.id===measurement.areaId),candidate=result.candidates.find(c=>c.cohort===measurement.cohort);
   if(!area||!candidate)throw Error("Grupo de catálogo sin procedencia.");
   // Only opportunities with observed difficulty (including resolved or reopened
   // ones). Successful-only or zero-denominator groups are not diagnosed.
   if(measurement.difficulties===0&&candidate.recurrence===0)continue;
   const evidence=result.trace.observations.filter(o=>o.status==="eligible"&&o.cohort===measurement.cohort).map(o=>o.id);
   if(!evidence.length)throw Error("Grupo de catálogo sin evidencia elegible.");
   rows.push({category:label(area.taxonomy)?area.taxonomy:null,label:label(area.taxonomy),criterion:area.criterion,
    goalId:input.goal.id,goalVersion:input.goal.version,rubricId:input.rubric.id,rubricVersion:input.rubric.version,
    areaId:area.id,cohort:measurement.cohort,runId:active.id,runCreatedAt:active.createdAt,comparison:{...measurement.comparison},
    state:candidate.state,denominator:measurement.denominator,difficulties:measurement.difficulties,evidenceIds:evidence});
  }
 }
 return {studentId:student.id,name:student.name,status:!ready?"pending-review":pendingSources?"pending-sources":"reviewed-cut",
  pendingSources,runId:ready?active.id:null,runCreatedAt:ready?active.createdAt:null,rows,published:state.catalog??{status:"empty"}};
}
export function ownerCatalogView(cuts,startedAt,completedAt){
 if(!Number.isFinite(startedAt)||!Number.isFinite(completedAt)||completedAt<startedAt)throw Error("Tiempo de consulta no acreditado.");
 const durationMs=completedAt-startedAt;
 const status=!cuts.length?"empty":cuts.some(c=>c.status==="unavailable")?"unavailable":durationMs>60000?"lag":cuts.some(c=>c.status!=="reviewed-cut")?"pending-review":"reviewed-cut";
 return {format:CATALOG_VERSION,status,startedAt:new Date(startedAt).toISOString(),observedAt:new Date(completedAt).toISOString(),durationMs,
  classification:"reviewed-evidence-only",students:cuts};
}
