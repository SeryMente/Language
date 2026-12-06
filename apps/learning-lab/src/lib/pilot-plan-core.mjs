// Read-only owner lifecycle; a published proposal, a decision, an actual intervention,
// and a later evaluated run are distinct. Never infer student agreement or completion.
export function planLifecycle(state){
 const publication=state.publication;
 if(!publication||publication.request.kind!=="publication"||publication.request.reportFormat!=="longitudinal-v1")return null;
 const decision=state.planDecision;
 if(!decision||decision.planId!==publication.id)return{status:"deliberation",performed:0,evaluated:0};
 if(decision.decision!=="agree")return{status:"revision-requested",performed:0,evaluated:0};
 const interventions=(state.interventions??[]).filter(e=>e.payload.publicationId===publication.id&&e.payload.planAgreementId===decision.id&&e.payload.performed===true);
 if(!interventions.length)return{status:"agreed",performed:0,evaluated:0};
 const evaluated=interventions.filter(e=>(state.runs??[]).some(run=>{
  if(run.request.goalId!==publication.request.goalId||run.request.rubricId!==publication.request.rubricId)return false;
  const input=run.payload.input,result=run.payload.result;
  if(!input.interventions.some(i=>i.id===e.id))return false;
  const reviewedIds=new Set(input.observations.filter(o=>o.interventionId===e.id&&o.phase!=="base").map(o=>o.id));
  const productions=new Set(result.trace.observations.filter(o=>reviewedIds.has(o.id)&&o.status==="eligible"&&o.cohort===e.payload.cohort&&["success","difficulty"].includes(o.outcome)).map(o=>o.productionId));
  return result.trace.transitions.some(t=>t.cohort===e.payload.cohort&&productions.has(t.productionId)&&["success","failure"].includes(t.status));
 })).length;
 return{status:evaluated===interventions.length?"evaluated":"in-practice",performed:interventions.length,evaluated};
}
