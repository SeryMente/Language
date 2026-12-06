// ABDF D02 experimental kernel. No network, clock, storage or model calls.
// The input registry must be resolved from authorized, immutable published records by the caller.
// Version is a candidate implementation identifier, not an OCP or product version.
export const VERSION="D02-contract-candidate-2";
export const REFERENCE=Object.freeze({corroborate:2,transfer:2,priority:"impact"});
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const text=x=>typeof x==="string"&&x.trim().length>0;
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const sha=x=>typeof x==="string"&&/^[0-9a-f]{64}$/.test(x);
const among=(x,choices)=>choices.includes(x);
const key=(...values)=>JSON.stringify(values);
const comparisonFields=x=>[x.comparisonKey,x.taskClass,x.context,x.modality,x.language,x.help];
const comparisonValid=x=>comparisonFields(x).slice(0,5).every(text)&&among(x.help,["none","documented","unknown"]);
function must(ok,msg){if(!ok)throw new TypeError(msg);}
function byId(values,label){
 must(Array.isArray(values),label+" must be an array");
 const m=new Map();for(const x of values){must(x&&text(x.id)&&!m.has(x.id),label+" missing/duplicate identity");m.set(x.id,x);}return m;
}
export function evaluate(input){
 must(input&&typeof input==="object","Missing input");
 const {goal,rubric,sources=[],observations=[],interventions=[],cut,parameters=REFERENCE}=input;
 must(integer(cut),"Explicit non-negative integer cutoff required");
 must(integer(parameters.corroborate)&&parameters.corroborate>=1&&parameters.corroborate<=6&&integer(parameters.transfer)&&parameters.transfer>=1&&parameters.transfer<=6&&among(parameters.priority,["impact","frequency"]),"Invalid experiment parameters");
 const rules={corroborate:parameters.corroborate,transfer:parameters.transfer,priority:parameters.priority};
 const trace={engine:VERSION,rules,cut,goalId:goal?.id??null,goalVersion:goal?.version??null,rubricId:rubric?.id??null,rubricVersion:rubric?.version??null,observations:[]};
 // Never score a proposed or unagreed objective.
 if(!goal||goal.approved!==true)return {status:"goal-not-approved",measurements:[],equivalences:[],candidates:[],priorities:{intervention:[],research:[]},trace,actions:[]};
 must(text(goal.id)&&integer(goal.version)&&goal.version>0&&text(goal.targetLanguage),"Invalid approved objective");
 must(rubric&&text(rubric.id)&&integer(rubric.version)&&rubric.version>0&&rubric.goalId===goal.id&&rubric.goalVersion===goal.version&&rubric.scale==="binary-reviewed-opportunity","Invalid or mismatched binary rubric");
 const areas=byId(rubric.areas,"Rubric areas");
 for(const a of areas.values())must(text(a.criterion)&&text(a.exercise)&&integer(a.relevance)&&a.relevance<=2&&integer(a.practiceUtility)&&a.practiceUtility<=2,"Invalid area specification");
 const registry=byId(sources,"Original registry");
 for(const s of registry.values())must(text(s.sessionId)&&sha(s.sha256)&&integer(s.durationMs)&&s.durationMs>0&&among(s.kind,["formal-original","practice-original","derivative"]),"Invalid source registry");
 const actionMap=byId(interventions,"Interventions");
 for(const i of actionMap.values())must(areas.has(i.areaId)&&i.goalId===goal.id&&i.goalVersion===goal.version&&i.rubricId===rubric.id&&i.rubricVersion===rubric.version&&comparisonValid(i)&&integer(i.order)&&i.reviewed===true,"Invalid intervention");
 const obs=byId(observations,"Observations");
 const rows=[...obs.values()].sort((a,b)=>cmp(a.id,b.id));
 const groups=new Map(),productions=new Map(),spans=new Map(),decisions=new Map(),preGroupRejected=new Set(),grouped=new Set(),identityVariants=new Map(),sourceOrders=new Map();
 const productionKey=o=>key(o.areaId,o.productionId);
 function reject(o,why){if(!decisions.has(o.id))decisions.set(o.id,{id:o.id,status:"excluded",reason:why});}
 for(const o of rows){
  must(integer(o.order)&&text(o.productionId)&&text(o.sessionId)&&text(o.areaId)&&text(o.sourceId)&&integer(o.startMs)&&integer(o.endMs)&&o.endMs>o.startMs,"Malformed observation "+o.id);
  if(o.order>cut){reject(o,"after-cutoff");continue;}
  if(o.goalId!==goal.id||o.goalVersion!==goal.version||o.rubricId!==rubric.id||o.rubricVersion!==rubric.version||!areas.has(o.areaId)){reject(o,"objective-or-rubric-mismatch");continue;}
  const s=registry.get(o.sourceId);
  if(!s||s.kind==="derivative"||s.sha256!==o.sourceSha256||s.sessionId!==o.sessionId||o.endMs>s.durationMs){preGroupRejected.add(productionKey(o));reject(o,"source-not-verified-original");continue;}
  if(!text(o.taskClass)||!text(o.context)||!text(o.modality)||!text(o.comparisonKey)||!text(o.language)||!among(o.help,["none","documented","unknown"])||!among(o.phase,["base","new","followup"])||!among(o.speaker,["student","teacher","unknown"])||!among(o.attribution,["teacher-reviewed","unresolved"])||!among(o.quality,["adequate","insufficient","unknown"])||!among(o.coverage,["complete","partial","unknown"])||!among(o.opportunity,["eligible","not-eligible","unknown"])||!among(o.outcome,["success","difficulty","insufficient"])||typeof o.independent!=="boolean"||!integer(o.impact)||o.impact>2||!text(o.reason)||!text(o.reviewedBy)){
   preGroupRejected.add(productionKey(o));reject(o,"unreviewed-or-incomplete-metadata");continue;
  }
  // Comparison is intentionally stricter than a free-form key.
  const cohort=key(o.areaId,...comparisonFields(o));
  const pkey=key(cohort,o.productionId);
  const p=productions.get(pkey)||{cohort,id:o.productionId,sessionId:o.sessionId,phase:o.phase,order:o.order,interventionId:o.interventionId??null,rows:[],invalid:false};
  if(p.sessionId!==o.sessionId||p.phase!==o.phase||p.order!==o.order||p.interventionId!==(o.interventionId??null))p.invalid=true;
  p.rows.push(o);productions.set(pkey,p);grouped.add(o.id);
  const identity=productionKey(o),variants=identityVariants.get(identity)||new Set();variants.add(p);identityVariants.set(identity,variants);
  const sourceOrder=key(o.areaId,s.sha256,o.order),sameOrder=sourceOrders.get(sourceOrder)||new Set();sameOrder.add(p);sourceOrders.set(sourceOrder,sameOrder);
  const g=groups.get(cohort)||{area:areas.get(o.areaId),comparison:{key:o.comparisonKey,taskClass:o.taskClass,context:o.context,modality:o.modality,language:o.language,help:o.help},cohort,productions:[]};
  groups.set(cohort,g);
  // Same original interval and criterion must never become two independent observations.
  const span=key(o.areaId,s.sha256,o.startMs,o.endMs);
  const seen=spans.get(span)||[];seen.push({o,p});spans.set(span,seen);
 }
 // A reviewed production cannot be split into multiple comparison cohorts, nor can
 // one original and one chronological position establish multiple independent productions.
 // Exclude ambiguous identities rather than infer which label is authoritative.
 for(const variants of [...identityVariants.values(),...sourceOrders.values()])if(variants.size>1)for(const p of variants)p.invalid=true;
 // Exact duplicate rows with the same semantic record count once; conflicting aliases invalidate
 // all involved productions. Different areas can legitimately inspect the same original interval.
 for(const matches of spans.values()){
  if(matches.length<=1)continue;
  const canonical=matches[0];
  const normalized=o=>JSON.stringify([o.productionId,o.sessionId,o.order,o.phase,o.interventionId??null,o.comparisonKey,o.taskClass,o.context,o.modality,o.language,o.help,o.speaker,o.attribution,o.quality,o.coverage,o.opportunity,o.outcome,o.independent,o.impact,o.reason,o.reviewedBy]);
  if(matches.every(x=>normalized(x.o)===normalized(canonical.o))){
   for(const x of matches.slice(1))reject(x.o,"duplicate-original-interval");
  }else{
   for(const x of matches){x.p.invalid=true;reject(x.o,"conflicting-original-interval");}
  }
 }
 // Detect overlapping aliases in distinct productions of the same criterion; no silent
 // double counting by relabeling an extract or taking two cuts of the same performance.
 const buckets=new Map();
 for(const p of productions.values())for(const o of p.rows){
  if(decisions.has(o.id))continue;
  const k=key(o.areaId,o.sourceSha256),list=buckets.get(k)||[];list.push({o,p});buckets.set(k,list);
 }
 for(const b of buckets.values()){
  b.sort((a,z)=>a.o.startMs-z.o.startMs||a.o.endMs-z.o.endMs||cmp(a.o.id,z.o.id));
  for(let j=0;j<b.length;j++)for(let k=j+1;k<b.length&&b[k].o.startMs<b[j].o.endMs;k++){
   if(b[j].p===b[k].p){
    // Ambiguous overlapping opportunities for one binary criterion cannot both count.
    b[j].p.invalid=true;reject(b[j].o,"overlapping-opportunities");reject(b[k].o,"overlapping-opportunities");
   }else{
    b[j].p.invalid=true;b[k].p.invalid=true;reject(b[j].o,"overlapping-productions");reject(b[k].o,"overlapping-productions");
   }
  }
 }
 for(const p of productions.values()){
  const g=groups.get(p.cohort);
  const rows=p.rows.filter(o=>!decisions.has(o.id));
  const invalidCoverage=p.rows.some(o=>o.coverage!=="complete");
  const evaluated=[];
  for(const o of rows){
   let reason=null;
   if(p.invalid||preGroupRejected.has(productionKey(o)))reason="ambiguous-production";
   else if(invalidCoverage)reason="incomplete-production-coverage";
   else if(o.speaker!=="student"||o.attribution!=="teacher-reviewed")reason="speaker-not-attributed-to-student";
   else if(o.language!==goal.targetLanguage)reason="not-target-language";
   else if(!o.independent)reason="not-independent";
   else if(o.help==="unknown")reason="assistance-unknown";
   else if(o.quality!=="adequate")reason="inadequate-audio-quality";
   else if(o.opportunity!=="eligible")reason=o.opportunity==="unknown"?"opportunity-unresolved":"not-an-opportunity";
   if(reason){reject(o,reason);continue;}
   if(o.outcome==="insufficient"){decisions.set(o.id,{id:o.id,status:"insufficient",reason:o.reason,cohort:p.cohort});evaluated.push(o);continue;}
   decisions.set(o.id,{id:o.id,status:"eligible",outcome:o.outcome,cohort:p.cohort,sourceId:o.sourceId,sourceSha256:o.sourceSha256,startMs:o.startMs,endMs:o.endMs,sessionId:o.sessionId,productionId:o.productionId,reviewedBy:o.reviewedBy,reason:o.reason});
   evaluated.push(o);
  }
  const failures=evaluated.filter(o=>o.outcome==="difficulty"),success=evaluated.filter(o=>o.outcome==="success");
  const insufficient=evaluated.filter(o=>o.outcome==="insufficient").length;
  g.productions.push({...p,rows:undefined,evidence:evaluated.map(o=>o.id),failures:failures.length,successes:success.length,insufficient,excluded:p.rows.filter(o=>decisions.get(o.id)?.status==="excluded").length,impact:Math.max(0,...failures.map(o=>o.impact)),fullySuccessful:evaluated.length>0&&evaluated.every(o=>o.outcome==="success")&&!p.invalid&&!invalidCoverage&&!p.rows.some(o=>{const d=decisions.get(o.id);return d?.status==="excluded"&&d.reason!=="duplicate-original-interval";})});
 }
 const measurements=[],equivalences=[],candidates=[],actions=[];trace.transitions=[];
 for(const [cohort,g] of [...groups.entries()].sort((a,b)=>cmp(a[0],b[0]))){
  const p=g.productions.sort((a,b)=>a.order-b.order||cmp(a.id,b.id));
  const base=p.filter(x=>x.phase==="base");
  const successes=base.reduce((n,x)=>n+x.successes,0),difficulties=base.reduce((n,x)=>n+x.failures,0);
  const denominator=successes+difficulties,insufficient=base.reduce((n,x)=>n+x.insufficient,0),excluded=p.reduce((n,x)=>n+x.excluded,0);
  const recurrence=base.filter(x=>x.failures>0).length,impact=Math.max(0,...base.map(x=>x.impact));
  const corroborated=recurrence>=rules.corroborate;
  let state=denominator===0?"insufficient-evidence":difficulties===0?"observed-success":corroborated?"corroborated":"observation";
  const baseOrder=Math.max(-1,...base.map(x=>x.order)),baseIds=new Set(base.map(x=>x.id));
  let streak=[],resolution=null,intervention=null;
  // Only new, comparable, unaided productions after an identified reviewed intervention count.
  // Chronological ties are ambiguous, never resolved by identifiers or insertion order.
  const followups=p.filter(x=>x.phase!=="base"),orderCounts=new Map();
  for(const x of followups)orderCounts.set(x.order,(orderCounts.get(x.order)||0)+1);
  const cohortActions=[...actionMap.values()].filter(a=>key(a.areaId,...comparisonFields(a))===cohort);
  for(const x of followups){
   if(x.order<=baseOrder||baseIds.has(x.id)){trace.transitions.push({cohort,productionId:x.id,status:"excluded",reason:"not-after-independent-baseline"});continue;}
   if(orderCounts.get(x.order)>1){trace.transitions.push({cohort,productionId:x.id,status:"excluded",reason:"duplicate-or-ambiguous-order"});continue;}
   if(!corroborated){trace.transitions.push({cohort,productionId:x.id,status:"excluded",reason:"baseline-not-corroborated"});continue;}
   const a=actionMap.get(x.interventionId);
   const compatible=a&&key(a.areaId,...comparisonFields(a))===cohort;
   if(!compatible||a.order<baseOrder||x.order<=a.order||g.comparison.help!=="none"){trace.transitions.push({cohort,productionId:x.id,status:"excluded",reason:"no-matching-reviewed-intervention-or-comparability"});continue;}
   const preceding=cohortActions.filter(v=>v.order<x.order),latestOrder=Math.max(-1,...preceding.map(v=>v.order));
   const latest=preceding.filter(v=>v.order===latestOrder);
   if(latest.length!==1||latest[0].id!==x.interventionId){trace.transitions.push({cohort,productionId:x.id,status:"excluded",reason:"ambiguous-or-superseded-intervention"});continue;}
   if(intervention!==a.id){intervention=a.id;streak=[];resolution=null;state="corroborated";}
   // Two differently named productions at exactly the same chronological order
   // cannot by themselves establish a later stage; the ordering must be explicit.
   if(x.failures>0){
    trace.transitions.push({cohort,productionId:x.id,status:"failure",reason:"documented-difficulty",previousState:state});
    if(resolution||state==="reopened")state="reopened";else state="corroborated";
    streak=[];resolution=null;continue;
   }
   if(!x.fullySuccessful){trace.transitions.push({cohort,productionId:x.id,status:"excluded",reason:"not-fully-successful-reviewed-production"});continue;}
   if(x.phase==="new"){
    if(resolution)continue;
    if(streak.some(v=>v.id===x.id||v.order===x.order)){trace.transitions.push({cohort,productionId:x.id,status:"excluded",reason:"duplicate-or-ambiguous-order"});continue;}
    streak.push(x);trace.transitions.push({cohort,productionId:x.id,status:"success",reason:"new-independent-production"});
    if(streak.length>=rules.transfer){resolution={order:x.order,sessionId:x.sessionId};state="provisional-resolution";}
   }else if(x.phase==="followup"&&resolution&&x.order>resolution.order&&x.sessionId!==resolution.sessionId){state="retention-observed";trace.transitions.push({cohort,productionId:x.id,status:"success",reason:"later-session-retention"});}
  }
  const rate=denominator?difficulties/denominator:null;
  const m={cohort,areaId:g.area.id,comparison:g.comparison,successes,difficulties,denominator,insufficient,excluded,difficultyRate:rate,successRate:denominator?successes/denominator:null,baselineProductions:base.map(x=>x.id),baselineSessions:[...new Set(base.map(x=>x.sessionId))].sort(cmp),status:denominator?"measured":"no-estimate",sources:base.flatMap(x=>x.evidence)};
  measurements.push(m);equivalences.push({cohort,criterion:g.area.criterion,logros:successes,ocasionesEvaluables:denominator,proporcion:denominator?successes/denominator:null,status:m.status});
  const c={cohort,areaId:g.area.id,criterion:g.area.criterion,state,corroborated,recurrence,impact,relevance:g.area.relevance,practiceUtility:g.area.practiceUtility,difficultyRate:rate,transfers:streak.length,interventionId:intervention,resolution:resolution?{...resolution}:null,evidence:p.flatMap(x=>x.evidence)};
  candidates.push(c);
  const step=state==="corroborated"||state==="reopened"?{type:"propose-practice",text:g.area.exercise}:state==="observation"?{type:impact===2?"exploratory-practice":"collect-evidence",text:impact===2?g.area.exercise:"Collect another comparable independent production."}:state==="insufficient-evidence"?{type:"collect-evidence",text:"Obtain attributed, reviewed, comparable opportunities."}:state==="provisional-resolution"?{type:"followup",text:"Review an unaided comparable production in a later session."}:state==="retention-observed"?{type:"maintain",text:"Continue spaced follow-up."}:{type:"strength",text:"Preserve observed success as evidence."};
  actions.push({cohort,...step,teacherPublicationRequired:true});
 }
 // Explicit no-estimate row for each criterion without admissible group.
 for(const a of [...areas.values()].sort((a,b)=>cmp(a.id,b.id))){
  const unassigned=rows.filter(o=>o.areaId===a.id&&!grouped.has(o.id)&&decisions.get(o.id)?.status==="excluded").length;
  if(measurements.some(m=>m.areaId===a.id)&&unassigned===0)continue;
  const cohort=key(a.id,"no-comparable-evidence");
  measurements.push({cohort,areaId:a.id,comparison:null,successes:0,difficulties:0,denominator:0,insufficient:0,excluded:unassigned,difficultyRate:null,successRate:null,baselineProductions:[],baselineSessions:[],status:"no-estimate",sources:[]});
  equivalences.push({cohort,criterion:a.criterion,logros:0,ocasionesEvaluables:0,proporcion:null,status:"no-estimate"});
  candidates.push({cohort,areaId:a.id,criterion:a.criterion,state:"insufficient-evidence",corroborated:false,recurrence:0,impact:0,relevance:a.relevance,practiceUtility:a.practiceUtility,difficultyRate:null,transfers:0,interventionId:null,resolution:null,evidence:[]});
  actions.push({cohort,type:"collect-evidence",text:"Obtain attributed, reviewed, comparable opportunities.",teacherPublicationRequired:true});
 }
 const rank=(a,b)=>rules.priority==="impact"?(b.relevance-a.relevance||b.impact-a.impact||b.recurrence-a.recurrence||b.practiceUtility-a.practiceUtility||cmp(a.cohort,b.cohort)):(b.recurrence-a.recurrence||b.relevance-a.relevance||b.impact-a.impact||b.practiceUtility-a.practiceUtility||cmp(a.cohort,b.cohort));
 const intervention=candidates.filter(c=>["corroborated","reopened"].includes(c.state)).sort(rank).map(c=>c.cohort);
 const research=candidates.filter(c=>["insufficient-evidence","observation"].includes(c.state)).sort(rank).map(c=>c.cohort);
 trace.observations=rows.map(o=>decisions.get(o.id)||{id:o.id,status:"excluded",reason:"not-evaluable"});
 const exclusionReasons=new Map();for(const o of trace.observations)if(o.status==="excluded")exclusionReasons.set(o.reason,(exclusionReasons.get(o.reason)||0)+1);
 trace.exclusionSummary={total:trace.observations.filter(o=>o.status==="excluded").length,unassigned:rows.filter(o=>!grouped.has(o.id)&&decisions.get(o.id)?.status==="excluded").length,byReason:[...exclusionReasons.entries()].sort((a,b)=>cmp(a[0],b[0])).map(([reason,count])=>({reason,count}))};
 return{status:"experimental-teacher-review-required",measurements,equivalences,candidates,priorities:{intervention,research},trace,actions};
}
export const evaluar=evaluate;
