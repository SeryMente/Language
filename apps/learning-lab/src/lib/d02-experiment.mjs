// Local read-only experiment against an exact stored reference, not a publication.
import {evaluate,REFERENCE,VERSION} from "./motor-d02.mjs";
import {evaluate as evaluateV1,VERSION as VERSION_V1} from "./motor-d02-v1.mjs";
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const requireOK=(x,msg)=>{if(!x)throw new Error(msg);};
/** @param {any} payload @param {{corroborate:number,transfer:number,priority:string}} parameters */
export function compareD02Experiment(payload,parameters){
 requireOK(payload?.status==="candidate-teacher-review-required"&&(payload.engine===VERSION||payload.engine===VERSION_V1)&&payload.input?.goal?.approved===true&&/^[a-f0-9]{64}$/.test(payload.inputSha256)&&/^[a-f0-9]{64}$/.test(payload.resultSha256),"Corrida de referencia no acreditada.");
 requireOK(equal(payload.input.parameters,REFERENCE),"La configuración guardada no es la referencia vigente de este motor.");
 requireOK(parameters&&Object.keys(parameters).sort().join(",")==="corroborate,priority,transfer"&&Number.isSafeInteger(parameters.corroborate)&&parameters.corroborate>=1&&parameters.corroborate<=6&&Number.isSafeInteger(parameters.transfer)&&parameters.transfer>=1&&parameters.transfer<=6&&["impact","frequency"].includes(parameters.priority),"Parámetros de ensayo inválidos.");
 const evaluateStored=payload.engine===VERSION_V1?evaluateV1:evaluate;
 const ref=evaluateStored(payload.input);
 requireOK(equal(ref,payload.result),"La referencia no se reproduce exactamente; ensayo bloqueado.");
 const variant=evaluateStored({...payload.input,parameters:{...parameters}});
 requireOK(equal(ref.measurements,variant.measurements)&&equal(ref.equivalences,variant.equivalences)&&equal(ref.trace.observations,variant.trace.observations),"El ensayo cambió la evidencia o denominadores; resultado descartado.");
 const changedParameters=[
  ...(REFERENCE.corroborate!==parameters.corroborate?[{key:"corroborate",label:"Producciones para corroborar",reference:REFERENCE.corroborate,variant:parameters.corroborate}]:[]),
  ...(REFERENCE.transfer!==parameters.transfer?[{key:"transfer",label:"Producciones nuevas para resolución provisional",reference:REFERENCE.transfer,variant:parameters.transfer}]:[]),
  ...(REFERENCE.priority!==parameters.priority?[{key:"priority",label:"Orden de prioridad",reference:REFERENCE.priority,variant:parameters.priority}]:[])
 ];
 const rank=(r,cohort)=>{for(const kind of ["intervention","research"]){const n=r.priorities[kind].indexOf(cohort);if(n>=0)return{kind,position:n+1};}return null;};
 const rows=ref.candidates.map(c=>{
  const v=variant.candidates.find(x=>x.cohort===c.cohort),m=ref.measurements.find(x=>x.cohort===c.cohort),a=ref.actions.find(x=>x.cohort===c.cohort),b=variant.actions.find(x=>x.cohort===c.cohort),area=payload.input.rubric.areas.find(x=>x.id===c.areaId),r1=rank(ref,c.cohort),r2=rank(variant,c.cohort);
  requireOK(v&&m&&a&&b&&area,"Grupo de evidencia incompleto.");
  const changed=c.state!==v.state||c.corroborated!==v.corroborated||c.transfers!==v.transfers||!equal(a,b)||!equal(r1,r2);
  return{cohort:c.cohort,criterion:area.criterion,exercise:area.exercise,measurement:{successes:m.successes,difficulties:m.difficulties,denominator:m.denominator,excluded:m.excluded,insufficient:m.insufficient,difficultyRate:m.difficultyRate},recurrence:c.recurrence,reference:{state:c.state,corroborated:c.corroborated,transfers:c.transfers,action:{type:a.type,text:a.text},rank:r1},variant:{state:v.state,corroborated:v.corroborated,transfers:v.transfers,action:{type:b.type,text:b.text},rank:r2},changed,
   referenceTransitions:ref.trace.transitions.filter(t=>t.cohort===c.cohort),variantTransitions:variant.trace.transitions.filter(t=>t.cohort===c.cohort)};
 });
 return{status:"local-experiment-not-published",engine:payload.engine,inputSha256:payload.inputSha256,referenceResultSha256:payload.resultSha256,reference:{...REFERENCE},parameters:{...parameters},changedParameters,evidenceUnchanged:true,rows};
}
