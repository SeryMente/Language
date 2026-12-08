import test from "node:test";
import assert from "node:assert/strict";
import {evaluate,REFERENCE,VERSION} from "../src/lib/motor-d02.mjs";
import {compareD02Experiment} from "../src/lib/d02-experiment.mjs";
const goal={id:"goal-synthetic",version:1,approved:true,targetLanguage:"es"};
const rubric={id:"rubric-synthetic",version:1,goalId:goal.id,goalVersion:1,scale:"binary-reviewed-opportunity",areas:[
 {id:"participants",criterion:"Listener identifies participants and request",exercise:"Describe a new exchange.",relevance:2,practiceUtility:2},
 {id:"verb",criterion:"Listener identifies the action",exercise:"Describe a new action.",relevance:1,practiceUtility:2}
]};
const source=(id,sessionId,kind="formal-original",sha256=id.charCodeAt(id.length-1).toString(16).padStart(2,"0").repeat(32))=>({id,sessionId,kind,sha256,durationMs:30000});
const sources=[source("o1","s1"),source("o2","s2"),source("o3","s3"),source("o4","s4"),source("o5","s5"),source("o6","s6"),source("o7","s7"),source("d1","s1","derivative"),source("alias1","s1","formal-original",source("o1","s1").sha256)];
function obs(id,n,patch={}){
 const s=sources[n-1];return {id,order:n,productionId:"p"+n,sessionId:s.sessionId,sourceId:s.id,sourceSha256:s.sha256,startMs:0,endMs:1000,areaId:"participants",goalId:goal.id,goalVersion:1,rubricId:rubric.id,rubricVersion:1,taskClass:"narrative",context:"independent comparable",modality:"oral",comparisonKey:"narrative-1",language:"es",help:"none",phase:"base",speaker:"student",attribution:"teacher-reviewed",quality:"adequate",coverage:"complete",opportunity:"eligible",outcome:"difficulty",independent:true,impact:2,reason:"Synthetic teacher review only",reviewedBy:"fixture-owner",...patch};
}
const intervention={id:"intervention-1",areaId:"participants",goalId:goal.id,goalVersion:1,rubricId:rubric.id,rubricVersion:1,comparisonKey:"narrative-1",taskClass:"narrative",context:"independent comparable",modality:"oral",language:"es",help:"none",order:2,reviewed:true};
const run=(observations,extra={})=>evaluate({goal,rubric,sources,interventions:[intervention],observations,cut:99,...extra});
const participant=r=>r.candidates.find(x=>x.areaId==="participants");
const measure=r=>r.measurements.find(x=>x.areaId==="participants");
const trace=(r,id)=>r.trace.observations.find(x=>x.id===id);
const b1=obs("b1",1),b2=obs("b2",2);
const n3=obs("n3",3,{phase:"new",outcome:"success",interventionId:intervention.id});
const n4=obs("n4",4,{phase:"new",outcome:"success",interventionId:intervention.id});
const f5=obs("f5",5,{phase:"followup",outcome:"success",interventionId:intervention.id});
test("no approved goal means no measurements or actions",()=>{assert.equal(run([b1],{goal:null}).status,"goal-not-approved");assert.deepEqual(run([b1],{goal:{...goal,approved:false}}).measurements,[]);});
test("empty cohort does not turn no estimate into 0 percent",()=>{const r=run([]);assert.equal(measure(r).denominator,0);assert.equal(measure(r).difficultyRate,null);assert.equal(participant(r).state,"insufficient-evidence");});
test("binary denominator and exclusions, no manufactured opportunities",()=>{const r=run([b1,obs("b1-success",1,{startMs:2000,endMs:3000,outcome:"success"}),obs("b1-insuff",1,{startMs:4000,endMs:5000,outcome:"insufficient"}),obs("not-opportunity",1,{startMs:6000,endMs:7000,opportunity:"not-eligible"}),b2]);const m=measure(r);assert.equal(m.denominator,3);assert.equal(m.difficulties,2);assert.equal(m.successes,1);assert.equal(m.insufficient,1);assert.equal(m.excluded,1);assert.equal(m.difficultyRate,2/3);assert.equal(participant(r).recurrence,2);assert.equal(r.trace.engine,VERSION);});
test("unknown speaker, teacher, language, help, independence and audio quality cannot establish learner performance",()=>{const variants=[{speaker:"unknown",attribution:"unresolved"},{speaker:"teacher"},{language:"en"},{help:"unknown"},{independent:false},{quality:"insufficient"}];for(const v of variants){const r=run([obs("x",1,v)]);assert.equal(r.measurements.reduce((n,m)=>n+m.denominator,0),0);assert.equal(trace(r,"x").status,"excluded");}});
test("partial coverage invalidates the production, not only an inconvenient row",()=>{const r=run([b1,obs("p",1,{coverage:"partial",startMs:2000,endMs:3000})]);assert.equal(measure(r).denominator,0);assert.equal(trace(r,"b1").reason,"incomplete-production-coverage");});
test("wrong version, derivative, out-of-bounds, wrong hash and cutoff fail closed",()=>{const r=run([obs("version",1,{rubricVersion:2}),obs("derived",1,{sourceId:sources[7].id,sourceSha256:sources[7].sha256}),obs("overflow",1,{endMs:30001}),obs("wronghash",1,{sourceSha256:"a".repeat(64)}),obs("future",2)],{cut:1});assert.equal(measure(r).denominator,0);assert.equal(trace(r,"future").reason,"after-cutoff");for(const id of ["version","derived","overflow","wronghash"])assert.equal(trace(r,id).status,"excluded");});
test("exact duplicates and aliases never inflate denominator",()=>{const r=run([b1,{...b1,id:"duplicate",sourceId:"alias1"}]);assert.equal(measure(r).denominator,1);assert.equal(participant(r).recurrence,1);assert.equal(trace(r,"duplicate").reason,"duplicate-original-interval");});
test("conflicting duplicate or relabelled production cannot count",()=>{const r=run([b1,{...b1,id:"duplicate",productionId:"fake-independent"}]);assert.equal(measure(r).denominator,0);assert.equal(trace(r,"b1").reason,"conflicting-original-interval");});
test("overlap is excluded rather than scored twice",()=>{const r=run([b1,obs("overlap",1,{startMs:500,endMs:2000,productionId:"another"})]);assert.equal(measure(r).denominator,0);assert.equal(trace(r,"overlap").reason,"overlapping-productions");});
test("same production multiple errors do not corroborate; independent comparable errors do",()=>{let r=run([b1,obs("b1-other",1,{startMs:2000,endMs:3000})]);assert.equal(participant(r).recurrence,1);assert.equal(participant(r).state,"observation");assert.equal(r.actions.find(x=>x.cohort===participant(r).cohort).type,"exploratory-practice");r=run([b1,b2]);assert.equal(participant(r).state,"corroborated");assert.equal(r.priorities.intervention.length,1);});
test("different comparable contexts and assistance remain distinct",()=>{const r=run([b1,obs("assisted",2,{help:"documented"}),obs("other-task",3,{taskClass:"dialogue"})]);assert.equal(r.measurements.filter(x=>x.areaId==="participants").length,3);assert.ok(r.candidates.filter(x=>x.areaId==="participants").every(x=>x.recurrence===1));assert.equal(r.priorities.intervention.length,0);});
test("two new independent, unaided successes only after intervention establish provisional resolution",()=>{assert.equal(participant(run([b1,b2,n3])).state,"corroborated");assert.equal(participant(run([b1,b2,n3,n4])).state,"provisional-resolution");assert.equal(participant(run([b1,b2,n3,n4],{interventions:[]})).state,"corroborated");assert.equal(participant(run([b1,b2,n3,{...n4,order:3}])).state,"corroborated");});
test("same session followup cannot establish retention; later session can",()=>{assert.equal(participant(run([b1,b2,n3,n4,f5])).state,"retention-observed");const same={...f5,sourceId:n4.sourceId,sourceSha256:n4.sourceSha256,sessionId:n4.sessionId,startMs:2000,endMs:3000};assert.equal(participant(run([b1,b2,n3,n4,same])).state,"provisional-resolution");});
test("documented regression reopens area",()=>{const relapse=obs("relapse",6,{phase:"followup",interventionId:intervention.id});assert.equal(participant(run([b1,b2,n3,n4,f5,relapse])).state,"reopened");});
test("unknown/partial/insufficient outcome cannot count as successful transfer",()=>{for(const patch of [{speaker:"unknown",attribution:"unresolved"},{coverage:"partial"},{outcome:"insufficient"},{independent:false}]){assert.equal(participant(run([b1,b2,n3,{...n4,...patch}])).state,"corroborated");}});
test("higher threshold changes only experimental result, not reference",()=>{const data=[b1,b2,n3,n4];const a=run(data);const b=run(data,{parameters:{...REFERENCE,transfer:3}});assert.equal(participant(a).state,"provisional-resolution");assert.equal(participant(b).state,"corroborated");assert.equal(REFERENCE.transfer,2);assert.deepEqual(run(data),a);});
test("intervention priorities and research priorities are separate and impact precedes frequency",()=>{const v1=obs("v1",1,{areaId:"verb",impact:1}),v2=obs("v2",2,{areaId:"verb",impact:1}),v3=obs("v3",3,{areaId:"verb",impact:1});const r=run([b1,b2,v1,v2,v3]);assert.equal(r.priorities.intervention[0],participant(r).cohort);const variant=run([b1,b2,v1,v2,v3],{parameters:{...REFERENCE,priority:"frequency"}});assert.equal(variant.candidates.find(x=>x.cohort===variant.priorities.intervention[0]).areaId,"verb");assert.deepEqual(r.priorities.research,[]);});
test("stable replay across input order, no mutations",()=>{const o=[b1,b2,n3,n4,f5],copy=JSON.stringify(o);const r=run(o);assert.deepEqual(run([...o].reverse()),r);assert.equal(JSON.stringify(o),copy);assert.equal(r.actions.every(a=>a.teacherPublicationRequired),true);});
test("duplicate IDs, missing evidence identity and invalid reference are rejected",()=>{assert.throws(()=>run([b1,b1]),/duplicate identity/);assert.throws(()=>run([{...b1,sourceId:""}]),/Malformed observation/);assert.throws(()=>run([b1],{parameters:{...REFERENCE,transfer:0}}),/Invalid experiment/);assert.throws(()=>run([b1],{rubric:{...rubric,goalVersion:2}}),/mismatched/);});

test("bad source within a reviewed production cannot silently leave a scored subset",()=>{const r=run([b1,obs("bad",1,{sourceSha256:"a".repeat(64),startMs:2000,endMs:3000})]);assert.equal(measure(r).denominator,0);assert.equal(trace(r,"b1").reason,"ambiguous-production");assert.equal(trace(r,"bad").reason,"source-not-verified-original");});
test("unreviewed metadata cannot silently preserve complete coverage in same production",()=>{const r=run([b1,obs("bad",1,{reviewedBy:"",startMs:2000,endMs:3000})]);assert.equal(measure(r).denominator,0);assert.equal(trace(r,"b1").reason,"ambiguous-production");});
test("intervention must match the whole comparison tuple, not merely its label",()=>{const r=run([b1,b2,n3,n4],{interventions:[{...intervention,context:"different context"}]});assert.equal(participant(r).state,"corroborated");assert.equal(r.trace.transitions.filter(t=>t.reason==="no-matching-reviewed-intervention-or-comparability").length,2);});
test("every new success or refusal has a transition trace",()=>{const r=run([b1,b2,n3,n4,f5]);assert.equal(r.trace.transitions.filter(t=>t.status==="success").length,3);assert.equal(r.trace.transitions.at(-1).reason,"later-session-retention");});

test("D02 lab compares exact immutable reference and restores rules",()=>{
 const input={goal,rubric,sources,interventions:[intervention],observations:[b1,b2,n3,n4],cut:99,parameters:{...REFERENCE}};
 const payload={status:"candidate-teacher-review-required",engine:VERSION,input,inputSha256:"1".repeat(64),result:evaluate(input),resultSha256:"2".repeat(64)},before=JSON.stringify(payload);
 const c=compareD02Experiment(payload,{...REFERENCE,transfer:3}),r=c.rows.find(x=>x.criterion===rubric.areas[0].criterion);
 assert.equal(r.reference.state,"provisional-resolution");assert.equal(r.variant.state,"corroborated");assert.equal(r.measurement.denominator,2);assert.equal(r.changed,true);assert.equal(c.evidenceUnchanged,true);assert.equal(JSON.stringify(payload),before);
 const reset=compareD02Experiment(payload,{...REFERENCE});assert.equal(reset.rows.filter(x=>x.changed).length,0);assert.equal(reset.changedParameters.length,0);assert.equal(JSON.stringify(payload),before);
});
test("D02 lab priority variant changes rank but not evidence or actions of reference",()=>{
 const input={goal,rubric,sources,interventions:[intervention],observations:[b1,b2,obs("v1",1,{areaId:"verb",impact:1}),obs("v2",2,{areaId:"verb",impact:1}),obs("v3",3,{areaId:"verb",impact:1})],cut:99,parameters:{...REFERENCE}};
 const payload={status:"candidate-teacher-review-required",engine:VERSION,input,inputSha256:"1".repeat(64),result:evaluate(input),resultSha256:"2".repeat(64)};
 const c=compareD02Experiment(payload,{...REFERENCE,priority:"frequency"}),r=c.rows.find(x=>x.criterion===rubric.areas[1].criterion);assert.equal(r.reference.rank.position,2);assert.equal(r.variant.rank.position,1);assert.equal(r.changed,true);assert.equal(c.evidenceUnchanged,true);
});
test("D02 lab rejects non-reproducible reference and invalid parameters",()=>{
 const input={goal,rubric,sources,interventions:[],observations:[],cut:0,parameters:{...REFERENCE}},p={status:"candidate-teacher-review-required",engine:VERSION,input,inputSha256:"1".repeat(64),result:evaluate(input),resultSha256:"2".repeat(64)};
 assert.throws(()=>compareD02Experiment({...p,result:{}},{...REFERENCE}),/no se reproduce/);
 assert.throws(()=>compareD02Experiment(p,{...REFERENCE,transfer:7}),/inválidos/);
 assert.throws(()=>compareD02Experiment(p,{...REFERENCE,extra:true}),/inválidos/);
 assert.ok(compareD02Experiment(p,{...REFERENCE,transfer:1}).rows.every(x=>x.measurement.difficultyRate===null&&x.variant.state==="insufficient-evidence"));
});

test("DF-01: one reviewed production cannot be counted in two comparison groups",()=>{
 const duplicate=obs("split",1,{startMs:2000,endMs:3000,context:"another label",comparisonKey:"another key"});
 const result=run([b1,duplicate]);
 assert.equal(result.measurements.filter(m=>m.areaId==="participants").reduce((n,m)=>n+m.denominator,0),0);
 assert.equal(trace(result,"b1").reason,"ambiguous-production");
 assert.equal(trace(result,"split").reason,"ambiguous-production");
});
test("DF-01: relabeled disjoint cuts at one original chronological position are ambiguous",()=>{
 const duplicate=obs("split",1,{startMs:2000,endMs:3000,productionId:"relabeled"});
 const result=run([b1,duplicate]);
 assert.equal(measure(result).denominator,0);
 assert.equal(participant(result).recurrence,0);
});
test("DF-02: repeated relapse retains reopened state",()=>{
 const f6=obs("relapse1",6,{phase:"followup",interventionId:intervention.id});
 const f7=obs("relapse2",7,{phase:"followup",interventionId:intervention.id});
 assert.equal(participant(run([b1,b2,n3,n4,f5,f6,f7])).state,"reopened");
});
test("DF-03: pre-group and later-phase exclusions remain visible beside measured evidence",()=>{
 const orphan=obs("orphan",3,{sourceSha256:"0".repeat(64)});
 const later=obs("bad-followup",5,{phase:"followup",interventionId:intervention.id,speaker:"unknown",outcome:"success"});
 const result=run([b1,b2,orphan,later]);
 assert.equal(result.measurements.filter(m=>m.areaId==="participants").reduce((n,m)=>n+m.excluded,0),2);
 assert.equal(result.trace.exclusionSummary.total,2);
 assert.equal(result.trace.exclusionSummary.unassigned,1);
 assert.equal(result.trace.exclusionSummary.byReason.reduce((n,r)=>n+r.count,0),2);
});
test("DF-05: equal-order success and difficulty are not ordered by identifiers",()=>{
 const s=obs("a-success",4,{phase:"new",outcome:"success",interventionId:intervention.id});
 const f=obs("z-failure",5,{order:4,phase:"new",interventionId:intervention.id});
 const a=run([b1,b2,n3,s,f]),b=run([b1,b2,n3,{...s,id:"z-success",productionId:"z-prod"},{...f,id:"a-failure",productionId:"a-prod"}]);
 assert.equal(participant(a).state,participant(b).state);
 assert.equal(participant(a).state,"corroborated");
 assert.equal(participant(a).transfers,1);
 assert.equal(a.trace.transitions.filter(t=>t.reason==="duplicate-or-ambiguous-order").length,2);
});
test("DF-04: second relapse still permits the next reviewed intervention through prepareD02",async()=>{
 const {prepareD02}=await import("../src/lib/d02-review.mjs");
 const f6=obs("relapse1",6,{phase:"followup",interventionId:intervention.id});
 const f7=obs("relapse2",7,{phase:"followup",interventionId:intervention.id});
 const all=[b1,b2,n3,n4,f5,f6,f7];
 const head="a".repeat(64),requestId="11111111-1111-4111-8111-111111111111";
 const cohort=JSON.stringify([intervention.areaId,intervention.comparisonKey,intervention.taskClass,intervention.context,intervention.modality,intervention.language,intervention.help]);
 const {id:actionId,...action}=intervention;
 const state={head,goal:{...goal,objectives:[]},rubric:{id:rubric.id,payload:{version:1,scale:rubric.scale,areas:rubric.areas}},sources,observations:all.map(({id,...payload})=>({id,payload})),interventions:[{id:actionId,payload:{...action,cohort,performedDate:"2026-12-01"}}],runs:[]};
 const request={goalId:goal.id,expectedHead:head,requestId,confirm:true,rubricId:rubric.id};
 const payload=prepareD02({...request,kind:"run"},state);
 state.runs.push({id:"run-reviewed",request:{goalId:goal.id,rubricId:rubric.id},payload});
 const next=prepareD02({...request,kind:"intervention",runId:"run-reviewed",cohort,order:8,performedDate:"2026-12-03",strategy:"Synthetic strategy",exercise:"Synthetic exercise",newTask:"New synthetic task",effort:"Synthetic effort",performed:true},state);
 assert.equal(next.baselineRunId,"run-reviewed");
 assert.equal(next.order,8);
});
test("historic v1 runs remain byte-for-byte reproducible; v2 is separate",async()=>{
 const {createHash}=await import("node:crypto");
 const {evaluate:oldEvaluate,VERSION:oldVersion}=await import("../src/lib/motor-d02-v1.mjs");
 const {replayD02}=await import("../src/lib/d02-review.mjs");
 const input={goal,rubric,sources,observations:[b1,b2,n3,n4],interventions:[intervention],cut:99,parameters:{...REFERENCE}};
 const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
 const result=oldEvaluate(input);
 const payload={status:"candidate-teacher-review-required",engine:oldVersion,input,inputSha256:hash(input),result,resultSha256:hash(result)};
 assert.deepEqual(replayD02(payload),result);
 assert.equal(compareD02Experiment(payload,{...REFERENCE}).engine,oldVersion);
 assert.notEqual(VERSION,oldVersion);
 assert.equal(evaluate(input).trace.engine,VERSION);
 assert.throws(()=>replayD02({...payload,resultSha256:"0".repeat(64)}),/reproducción/);
});
test("superseded intervention evidence cannot reset the current action",()=>{
 const a2={...intervention,id:"intervention-2",order:6};
 const prior=obs("relapse",6,{phase:"followup",interventionId:intervention.id});
 const n=obs("after",7,{phase:"new",outcome:"success",interventionId:a2.id});
 const late=obs("obsolete",7,{order:8,startMs:2000,endMs:3000,productionId:"obsolete-production",phase:"followup",interventionId:intervention.id});
 const r=run([b1,b2,n3,n4,f5,prior,n,late],{interventions:[intervention,a2]});
 assert.equal(participant(r).interventionId,a2.id);
 assert.ok(r.trace.transitions.some(t=>t.productionId===late.productionId&&t.reason==="ambiguous-or-superseded-intervention"));
});
test("teacher report is a selected immutable projection and rejects unmeasured groups",async()=>{
 const {createHash}=await import("node:crypto"),{normalizeD02,projectD02Publication,studentD02Report}=await import("../src/lib/d02-review.mjs");
 const input={goal,rubric,sources,observations:[b1,b2],interventions:[],cut:99,parameters:{...REFERENCE}};
 const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex"),result=evaluate(input);
 const run={id:"run-reviewed",request:{goalId:goal.id,rubricId:rubric.id},payload:{status:"candidate-teacher-review-required",engine:VERSION,input,inputSha256:hash(input),result,resultSha256:hash(result)}};
 const raw={kind:"publication",goalId:goal.id,rubricId:rubric.id,baseId:null,runId:run.id,requestId:"11111111-1111-4111-8111-111111111111",expectedHead:"a".repeat(64),confirm:true,reviewed:true,cohorts:[participant(result).cohort],teacherNote:"Reviewed synthetic note",nextStep:"Proposed synthetic next step"};
 const r=normalizeD02(raw),p=projectD02Publication(r,run);
 const student=studentD02Report({publication:{id:"pub-review",request:r,payload:p,createdAt:"2026-12-06T00:00:00Z"}});
 assert.equal(student.items.length,1);assert.equal(student.items[0].denominator,2);assert.equal(student.items[0].criterion,rubric.areas[0].criterion);assert.equal(student.teacherNote,raw.teacherNote);
 for(const k of ["runId","resultSha256","engine","trace","input","sourceId","cohort"])assert.ok(!(k in student)&&!(k in student.items[0]));
 assert.throws(()=>normalizeD02({...raw,reviewed:false}),/revisión/);
 assert.throws(()=>normalizeD02({...raw,cohorts:[raw.cohorts[0],raw.cohorts[0]]}),/duplicados/);
 assert.throws(()=>projectD02Publication({...r,cohorts:[result.measurements.find(m=>m.areaId==="verb").cohort]},run),/oportunidades/);
 assert.deepEqual(studentD02Report({publication:{request:{kind:"withdraw-publication"}}}),{status:"empty"});
});
test("longitudinal report preserves reviewed counts, separates phases and publishes only selected fields",async()=>{
 const {createHash}=await import("node:crypto"),{normalizeD02,projectD02Publication,studentD02Report}=await import("../src/lib/d02-review.mjs");
 const input={goal,rubric,sources,observations:[b1,b2,n3,n4,f5],interventions:[intervention],cut:99,parameters:{...REFERENCE}};
 const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex"),result=evaluate(input);
 const run={id:"run-reviewed",request:{goalId:goal.id,rubricId:rubric.id},payload:{status:"candidate-teacher-review-required",engine:VERSION,input,inputSha256:hash(input),result,resultSha256:hash(result)}};
 const r=normalizeD02({kind:"publication",goalId:goal.id,rubricId:rubric.id,baseId:null,runId:run.id,requestId:"11111111-1111-4111-8111-111111111111",expectedHead:"a".repeat(64),confirm:true,reviewed:true,cohorts:[participant(result).cohort],teacherNote:"Reviewed synthetic note",nextStep:"Synthetic next step",reportFormat:"longitudinal-v1",exercise:"Specific synthetic exercise",successMeasure:"Same reviewed criterion"});
 const p=projectD02Publication(r,run),student=studentD02Report({publication:{request:r,payload:p,createdAt:"2026-12-06T00:00:00Z"}});
 assert.deepEqual(student.items[0].series.map(x=>[x.order,x.phase,x.successes,x.difficulties,x.denominator]),[[1,"base",0,1,1],[2,"base",0,1,1],[3,"new",1,0,1],[4,"new",1,0,1],[5,"followup",1,0,1]]);
 assert.equal(student.exercise,r.exercise);assert.equal(student.successMeasure,r.successMeasure);
 assert.ok(student.items[0].series.every(x=>Object.keys(x).sort().join(",")==="denominator,difficulties,order,phase,successes"));
 const legacy=normalizeD02({...r,reportFormat:undefined});assert.ok(!("reportFormat" in legacy));
 assert.ok(!("series" in projectD02Publication(legacy,run).items[0]));
});
test("longitudinal evidence excludes ambiguous chronological follow-ups and reports no invented progress",async()=>{
 const {longitudinalEvidence}=await import("../src/lib/d02-longitudinal.mjs");
 const extra=obs("ambiguous",5,{order:4,phase:"new",interventionId:intervention.id,outcome:"difficulty"});
 const input={goal,rubric,sources,observations:[b1,b2,n3,n4,extra],interventions:[intervention],cut:99,parameters:{...REFERENCE}};
 const result=evaluate(input),series=longitudinalEvidence(input,result,participant(result).cohort);
 assert.deepEqual(series.map(x=>x.order),[1,2,3]);assert.equal(series.filter(x=>x.phase==="base").reduce((n,x)=>n+x.denominator,0),measure(result).denominator);
});
test("private language flow reserves explicit authorization, verifies time and speaker, and rejects fabricated model findings",async()=>{
 const {normalizeD02,prepareD02}=await import("../src/lib/d02-review.mjs"),{buildLanguageResult,resolveLanguageEvents}=await import("../src/lib/pilot-language-core.mjs");
 const source={...sources[0],id:"original-fixture",sessionId:"session-fixture",mimeType:"audio/wav",sizeBytes:4000},head="a".repeat(64),core={goalId:goal.id,expectedHead:head,requestId:"11111111-1111-4111-8111-111111111111",confirm:true};
 const state={head,goal:{...goal,objectives:[{original:"Synthetic objective"}]},rubric:{id:rubric.id,payload:{areas:rubric.areas}},sources:[source],language:[]};
 const rawReq={...core,kind:"language-request",operation:"transcribe",sourceId:source.id,authorizationReference:"Synthetic explicit permission",externalProcessing:true,reviewId:null,rubricId:null};
 assert.throws(()=>normalizeD02({...rawReq,externalProcessing:false}),/autorización/);
 assert.throws(()=>prepareD02(rawReq,state),/reserva/);
 const claim="22222222-2222-4222-8222-222222222222";
 const reserved=prepareD02(rawReq,state,null,{claim});
 const a={id:"attempt-1",request:normalizeD02(rawReq),payload:reserved};
 state.language.push(a);
 assert.throws(()=>prepareD02(rawReq,state,null,{claim}),/cambió/);
 const resultReq={...core,kind:"language-result",attemptId:a.id};
 const provider={text:"A synthetic phrase. Teacher phrase.",language:"es",segments:[{start:0,end:1,text:"A synthetic phrase."},{start:1,end:2,text:"Teacher phrase."}]};
 assert.throws(()=>buildLanguageResult(a,{...provider,segments:[{start:0,end:31,text:"too long"}]},state.language),/fuera/);
 const result={id:"result-1",request:normalizeD02(resultReq),payload:prepareD02(resultReq,state,null,{claim,raw:provider})};state.language.push(result);
 assert.ok(result.payload.segments.every(s=>s.speaker==="unknown"));
 assert.throws(()=>prepareD02(resultReq,state,null,{claim,raw:provider}),/completado/);
 const review={...core,kind:"language-review",operation:"transcribe",resultId:result.id,baseId:null,reviewed:true,assignments:[{segmentId:"segment-1",speaker:"student",text:"A synthetic phrase."},{segmentId:"segment-2",speaker:"teacher",text:"Teacher phrase."}]};
 assert.throws(()=>prepareD02({...review,assignments:review.assignments.slice(0,1)},state),/todos/);
 const reviewed={id:"review-1",request:normalizeD02(review),payload:prepareD02(review,state)};state.language.push(reviewed);
 const analyzeReq={...rawReq,operation:"analyze",reviewId:reviewed.id,rubricId:rubric.id,blockIndex:0};
 const a2={id:"attempt-2",request:normalizeD02(analyzeReq),payload:prepareD02(analyzeReq,state,null,{claim})};state.language.push(a2);
 const draft={summary:"Synthetic review",findings:[{criterion_id:"participants",segment_id:"segment-1",observed:"synthetic phrase",suggested:"synthetic suggestion",explanation:"synthetic reason",timestamp:.5}],lesson_recommendations:[]};
 assert.throws(()=>buildLanguageResult(a2,{...draft,findings:[{...draft.findings[0],segment_id:"segment-2",observed:"Teacher"}]},state.language),/hablante/);
 assert.throws(()=>buildLanguageResult(a2,{...draft,findings:[{...draft.findings[0],observed:"invented"}]},state.language),/literalmente/);
 const result2={id:"result-2",request:normalizeD02({...resultReq,attemptId:a2.id}),payload:prepareD02({...resultReq,attemptId:a2.id},state,null,{claim,raw:draft})};state.language.push(result2);
 const rev2={...core,kind:"language-review",operation:"analyze",resultId:result2.id,baseId:null,reviewed:true,acceptedFindings:["finding-1"],acceptedLessons:[],teacherNote:"Synthetic reviewed interpretation"};
 state.language.push({id:"review-2",request:normalizeD02(rev2),payload:prepareD02(rev2,state)});
 assert.equal(resolveLanguageEvents(state.language,goal.id).length,6);
 const {reviewedFindings,staleFindingObservations}=await import("../src/lib/pilot-finding-link.mjs");
 state.rubric.payload.version=1;state.rubric.payload.scale=rubric.scale;state.rubric.payload.areas=rubric.areas.map(a=>a.id==="verb"?{...a,id:"verb-area"}:a);state.observations=[];state.interventions=[];state.runs=[];
 const links=reviewedFindings(state);assert.equal(links.length,1);
 const linkedReq={...b1,...core,kind:"observation",logicalId:core.requestId,baseId:null,sourceId:source.id,areaId:"participants",productionId:"linked-production",startMs:0,endMs:1000,phase:"base",interventionId:null,listened:true,languageEvidence:{analysisReviewId:"review-2",findingId:"finding-1"}};
 const linked=prepareD02(linkedReq,state);assert.deepEqual(linked.languageEvidence,links[0]);assert.equal(linked.outcome,b1.outcome);
 assert.throws(()=>prepareD02({...linkedReq,endMs:400},state),/vínculo/);
 assert.throws(()=>prepareD02({...linkedReq,areaId:"verb-area"},state),/vínculo/);
 assert.throws(()=>prepareD02({...linkedReq,languageEvidence:{...linkedReq.languageEvidence,findingId:"invented"}},state),/vínculo/);
 state.observations=[{id:"linked-observation",payload:linked}];
 assert.deepEqual(staleFindingObservations(state.observations,links),[]);
 const earlier=prepareD02({...core,kind:"run",rubricId:rubric.id},state);assert.equal(earlier.input.observations[0].languageEvidence.segmentId,"segment-1");
 const correction={...review,baseId:reviewed.id,assignments:review.assignments.map(x=>x.segmentId==="segment-1"?{...x,text:"Revised synthetic phrase."}:x)};
 state.language.push({id:"review-3",request:normalizeD02(correction),payload:prepareD02(correction,state)});
 assert.equal(reviewedFindings(state).length,0);assert.deepEqual(staleFindingObservations(state.observations,[]),["linked-observation"]);
 assert.throws(()=>prepareD02({...core,kind:"run",rubricId:rubric.id},state),/revisión lingüística/);
 const {replayD02}=await import("../src/lib/d02-review.mjs");assert.deepEqual(replayD02(earlier),earlier.result);
 assert.deepEqual(resolveLanguageEvents(state.language,"other-goal"),[]);
});

test("reviewed transcript partitions every eligible segment exactly once and context never becomes scored evidence",async()=>{
 const {partitionReviewedSegments}=await import("../src/lib/pilot-language-blocks.mjs");
 const input=Array.from({length:205},(_,i)=>({id:"seg-"+i,startMs:i*100,endMs:i*100+90,text:"synthetic phrase",speaker:i===2?"teacher":"student"}));
 const blocks=partitionReviewedSegments(input,16000,100);
 assert.equal(blocks.length,3);
 assert.deepEqual(blocks.flatMap(b=>b.segmentIds),input.filter(s=>s.speaker==="student").map(s=>s.id));
 assert.deepEqual(blocks[1].contextIds,blocks[0].segmentIds.slice(-2));
 assert.equal(blocks[0].startMs,0);assert.equal(blocks[2].endMs,input.at(-1).endMs);
 assert.ok(blocks.every(b=>!b.segmentIds.includes("seg-2")&&b.contextIds.every(id=>!b.segmentIds.includes(id))));
 assert.throws(()=>partitionReviewedSegments(input,1,100),/excede/);
});
test("taxonomy and co-reviewed evidence preserve context without making causal or diagnostic claims",async()=>{
 const {TAXONOMY,coReviewedEvidence}=await import("../src/lib/d02-taxonomy.mjs");
 assert.equal(Object.keys(TAXONOMY).length,7);
 const v=obs("verb-other",1,{areaId:"verb",outcome:"success",startMs:100,endMs:900});
 const input={goal,rubric,sources,observations:[b1,b2,v],interventions:[],cut:99,parameters:{...REFERENCE}};
 const result=evaluate(input),pairs=coReviewedEvidence(input,result);
 assert.equal(pairs.length,1);assert.deepEqual(pairs[0].areaIds,["participants","verb"]);assert.equal(pairs[0].overlaps[0].startMs,100);assert.equal(pairs[0].overlaps[0].endMs,900);
 assert.deepEqual(coReviewedEvidence({...input,observations:[b1,b2,{...v,speaker:"unknown"}]},evaluate({...input,observations:[b1,b2,{...v,speaker:"unknown"}]})),[]);
});
test("conversation read receipts and strategy decisions require exact peer and predecessor",async()=>{
 const {conversationState,currentPlanDecision}=await import("../src/lib/pilot-conversation.mjs");
 const items=[{kind:"message",id:"message-1",sender:"student",text:"A",createdAt:"2026-12-06T01:00:00Z"},{kind:"message",id:"message-2",sender:"owner",text:"B",createdAt:"2026-12-06T01:01:00Z"},{kind:"read-receipt",reader:"owner",messageIds:["message-1"]}];
 assert.deepEqual(conversationState(items,"student").unread,["message-2"]);assert.deepEqual(conversationState(items,"owner").unread,[]);
 assert.throws(()=>conversationState([...items,{kind:"read-receipt",reader:"student",messageIds:["message-1"]}],"student"),/ajeno/);
 const a={id:"decision-1",kind:"plan-decision",planId:"plan-1",baseDecisionId:null,decision:"agree"},b={id:"decision-2",kind:"plan-decision",planId:"plan-1",baseDecisionId:a.id,decision:"request-change"};
 assert.equal(currentPlanDecision([b,a],"plan-1").id,b.id);assert.throws(()=>currentPlanDecision([a,{...b,baseDecisionId:null}],"plan-1"),/reconciliación/);
});
test("goal workflow distinguishes proposal, review, agreement, rejection and superseded publication",async()=>{
 const {proposalPhase,GOAL_FRAMEWORK}=await import("../src/lib/pilot-goal-core.mjs");
 assert.equal(GOAL_FRAMEWORK.length,5);assert.ok(GOAL_FRAMEWORK.every(x=>x.provenance.sourceKind==="design-proposal"&&!x.criterion));
 const p={id:"proposal",baseId:null,workflow:"reviewed-v1"},s={current:null,versions:[],agreements:[],reviews:[],rejections:[]};
 assert.equal(proposalPhase(p,s),"en-revision");
 s.reviews.push({proposalId:p.id});assert.equal(proposalPhase(p,s),"en-deliberacion");
 s.agreements.push({proposalId:p.id});assert.equal(proposalPhase(p,s),"acordada");
 s.rejections.push({proposalId:p.id});assert.equal(proposalPhase(p,s),"rechazada");
 const v={proposal:p,publication:{id:"pub"}};s.versions=[v];s.current=v;assert.equal(proposalPhase(p,s),"vigente");s.current={publication:{id:"pub2"}};assert.equal(proposalPhase(p,s),"sustituida");
});
test("plan lifecycle distinguishes actual agreement, performed intervention and comparable reviewed evaluation",async()=>{
 const {planLifecycle}=await import("../src/lib/pilot-plan-core.mjs");
 const s={publication:{id:"plan",request:{kind:"publication",reportFormat:"longitudinal-v1",goalId:"goal",rubricId:"rubric"}},planDecision:null,interventions:[],runs:[]};
 assert.equal(planLifecycle(s).status,"deliberation");
 s.planDecision={id:"decision",planId:"plan",decision:"request-change"};assert.equal(planLifecycle(s).status,"revision-requested");
 s.planDecision.decision="agree";assert.equal(planLifecycle(s).status,"agreed");
 s.interventions=[{id:"intervention",payload:{publicationId:"plan",planAgreementId:"decision",cohort:"c",performed:true}}];assert.equal(planLifecycle(s).status,"in-practice");
 s.runs=[{request:{goalId:"goal",rubricId:"rubric"},payload:{input:{interventions:[{id:"intervention"}],observations:[{id:"obs",interventionId:"intervention",phase:"new"}]},result:{trace:{observations:[{id:"obs",status:"eligible",outcome:"success",cohort:"c",productionId:"own-production"}],transitions:[{cohort:"c",status:"success",productionId:"own-production"}]}}}}];
 assert.equal(planLifecycle(s).status,"evaluated");
 s.runs[0].payload.result.trace.transitions[0].productionId="unrelated-production";assert.equal(planLifecycle(s).status,"in-practice");
 s.runs[0].payload.result.trace.transitions[0].productionId="own-production";
 s.runs[0].payload.result.trace.observations[0].status="excluded";assert.equal(planLifecycle(s).status,"in-practice");
});
test("plan-bound practice cannot prove a different or unverified agreement",async()=>{
 const {prepareD02}=await import("../src/lib/d02-review.mjs");
 const head="a".repeat(64),requestId="11111111-1111-4111-8111-111111111111";
 const cohort=JSON.stringify([intervention.areaId,intervention.comparisonKey,intervention.taskClass,intervention.context,intervention.modality,intervention.language,intervention.help]);
 const action={id:intervention.id,payload:{...intervention,cohort,performedDate:"2026-12-01",publicationId:"publication-current",planAgreementId:"agreement-current"}};
 const s={...sources[2],id:"practice-source-plan",kind:"practice-original",recordedDate:"2026-12-02",task:"plan-publication-current",planAgreementId:"agreement-current"};
 const state={head,goal:{...goal,objectives:[]},rubric:{id:rubric.id,payload:{version:1,scale:rubric.scale,areas:rubric.areas}},sources:[s],observations:[],interventions:[action]};
 const r={...n3,kind:"observation",logicalId:requestId,requestId,expectedHead:head,confirm:true,baseId:null,sourceId:s.id,productionId:"production-after",listened:true};
 assert.equal(prepareD02(r,state).sourceId,s.id);
 for(const patch of [{planAgreementId:"agreement-obsolete"},{planAgreementId:undefined},{task:"plan-publication-other"}]){
  assert.throws(()=>prepareD02(r,{...state,sources:[{...s,...patch}]}),/acuerdo exacto/);
 }
 assert.throws(()=>prepareD02(r,{...state,interventions:[{...action,payload:{...action.payload,publicationId:undefined,planAgreementId:undefined}}]}),/acuerdo exacto/);
 // Unlinked independent original retains normal teacher-reviewed evidence rules.
 assert.equal(prepareD02(r,{...state,sources:[{...s,task:"john4-well-v1",planAgreementId:undefined}]}).sourceId,s.id);
});

test("private source notes preserve original and history without an approved objective or score",async()=>{
 const {prepareD02,normalizeD02,resolveD02}=await import("../src/lib/d02-review.mjs");
 const head="a".repeat(64),requestId="11111111-1111-4111-8111-111111111111",s={...sources[0],id:"formal-source-note",sessionId:"formal-session-note"};
 const state={head,goal:null,sources:[s],sourceNotes:[]};
 const raw={kind:"source-note",requestId,expectedHead:head,goalId:null,confirm:true,logicalId:requestId,baseId:null,sourceId:s.id,startMs:100,endMs:200,status:"active",text:"Synthetic private note",reviewed:true};
 const r=normalizeD02(raw),payload=prepareD02(r,state);
 assert.equal(payload.sourceSha256,s.sha256);assert.equal(payload.scope,"private-note-not-scored");
 assert.throws(()=>prepareD02({...raw,endMs:s.durationMs+1},state),/excede/);
 assert.throws(()=>prepareD02(raw,{...state,sources:[{...s,kind:"derivative"}]}),/Identidad/);
 assert.throws(()=>prepareD02({...raw,reviewed:false},state),/revisión/);
 const event={id:"note-first",request:r,payload,actor:"owner",createdAt:"2026-12-06T00:00:00Z"};
 const revision={...raw,baseId:event.id,text:"Synthetic revised note"};
 const nextState={...state,sourceNotes:[event]};
 assert.equal(prepareD02(revision,nextState).text,revision.text);
 assert.throws(()=>prepareD02(raw,nextState),/cambió/);
 assert.throws(()=>prepareD02(revision,{...nextState,sources:[{...s,sha256:"f".repeat(64)}]}),/identidad/);
 const withdrawal=prepareD02({...revision,status:"withdrawn",text:"Synthetic withdrawal reason"},{...nextState,sources:[]});
 assert.equal(withdrawal.status,"withdrawn");
 assert.throws(()=>prepareD02({...revision,status:"withdrawn",startMs:101},nextState),/intervalo/);
 const empty=resolveD02([],null,[s]);
 assert.deepEqual(empty.sourceNotes,[]);assert.deepEqual(empty.observations,[]);assert.deepEqual(empty.runs,[]);
});

test("audio position highlights exact timestamp intervals without inventing pauses or speakers",async()=>{
 const {activeTranscriptSegments}=await import("../src/lib/pilot-language-blocks.mjs");
 const segments=[{id:"s1",startMs:100,endMs:500,speaker:"unknown"},{id:"s2",startMs:500,endMs:1000,speaker:"teacher"},{id:"s3",startMs:800,endMs:1200,speaker:"student"},{id:"s4",startMs:1400,endMs:1700,speaker:"unknown"},{id:"invalid",startMs:200,endMs:100}];
 const original=JSON.stringify(segments);
 assert.deepEqual(activeTranscriptSegments(segments,99.9),[]);assert.deepEqual(activeTranscriptSegments(segments,100),["s1"]);assert.deepEqual(activeTranscriptSegments(segments,500),["s2"]);assert.deepEqual(activeTranscriptSegments(segments,900),["s2","s3"]);assert.deepEqual(activeTranscriptSegments(segments,1000),["s3"]);assert.deepEqual(activeTranscriptSegments(segments,1250),[]);assert.deepEqual(activeTranscriptSegments(segments,1700),[]);assert.deepEqual(activeTranscriptSegments(segments,NaN),[]);assert.deepEqual(activeTranscriptSegments(segments,-1),[]);assert.equal(JSON.stringify(segments),original);
});

test("fluency measurement requires a manually reviewed complete learner turn, exact original intervals and a declared method",async()=>{
 const {normalizeFluencyEvidence,projectFluencyEvidence,comparableFluency,FLUENCY_METHOD,WORD_CONVENTION}=await import("../src/lib/pilot-fluency.mjs");
 const {prepareD02,normalizeD02,replayD02}=await import("../src/lib/d02-review.mjs");
 const g={...goal,objectives:[{criterion:"Reviewed oral fluency"}]},area={...rubric.areas[0],id:"fluency-area",taxonomy:"fluency"},rb={...rubric,areas:[area]},s={...sources[0],id:"fluency-original",sessionId:"fluency-session"};
 const head="a".repeat(64),rid="11111111-1111-4111-8111-111111111111",r={...b1,kind:"observation",goalId:g.id,rubricId:rb.id,requestId:rid,expectedHead:head,confirm:true,logicalId:rid,baseId:null,sourceId:s.id,productionId:"fluency-production",areaId:area.id,startMs:1000,endMs:11000,phase:"base",interventionId:null,listened:true,fluencyEvidence:{method:FLUENCY_METHOD,wordConvention:WORD_CONVENTION,words:20,minimumPauseMs:250,pauses:[{startMs:7000,endMs:7500},{startMs:3000,endMs:3500}],reviewed:true,singleSpeakerTurn:true}};
 const state={head,goal:g,rubric:{id:rb.id,payload:{version:1,scale:rb.scale,areas:rb.areas}},sources:[s],observations:[],interventions:[],runs:[]};
 const normalized=normalizeD02(r);assert.deepEqual(normalized.fluencyEvidence.pauses.map(p=>p.startMs),[3000,7000]);
 const p=prepareD02(r,state),f=p.fluencyEvidence;assert.equal(f.windowMs,10000);assert.equal(f.wordsPerMinute,120);assert.equal(f.pauseCount,2);assert.equal(f.pauseTimeMs,1000);assert.equal(f.pauseShare,.1);assert.equal(p.outcome,b1.outcome);assert.equal(p.sourceSha256,s.sha256);
 assert.equal(projectFluencyEvidence({...r.fluencyEvidence,pauses:[]},p,area,g.targetLanguage).pauseCount,0);
 for(const patch of [{reviewed:false},{singleSpeakerTurn:false},{words:0},{words:1.5},{minimumPauseMs:0},{minimumPauseMs:20000},{pauses:[{startMs:1000,endMs:1500}]},{pauses:[{startMs:3000,endMs:3100}]},{pauses:[{startMs:3000,endMs:3500},{startMs:3400,endMs:3900}]},{pauses:[{startMs:3000,endMs:3500},{startMs:3500,endMs:4000}]}])assert.throws(()=>projectFluencyEvidence({...r.fluencyEvidence,...patch},p,area,g.targetLanguage));
 for(const patch of [{speaker:"unknown"},{quality:"insufficient"},{coverage:"partial"},{language:"unknown"},{modality:"written"},{independent:false},{attribution:"unresolved"},{help:"unknown"}])assert.throws(()=>prepareD02({...r,...patch,outcome:"insufficient"},state),/medición requiere/);
 assert.throws(()=>projectFluencyEvidence(r.fluencyEvidence,p,{...area,taxonomy:"narrative"},g.targetLanguage),/fluidez/);
 assert.deepEqual(normalizeFluencyEvidence(r.fluencyEvidence),normalized.fluencyEvidence);
 const {fluencyEvidence:ignored,...without}=r;void ignored;
 const ordinary=prepareD02(without,state);assert.ok(!("fluencyEvidence" in ordinary));
 state.observations=[{id:"reviewed-fluency",request:normalized,payload:p}];
 const runPayload=prepareD02({kind:"run",goalId:g.id,rubricId:rb.id,requestId:rid,expectedHead:head,confirm:true},state);
 assert.deepEqual(replayD02(runPayload),runPayload.result);
 const groups=comparableFluency(runPayload.input,runPayload.result);assert.equal(groups.length,1);assert.equal(groups[0].points[0].wordsPerMinute,120);
 assert.equal(runPayload.result.measurements[0].denominator,1);
 assert.deepEqual(comparableFluency(runPayload.input,{trace:{observations:[]}}),[]);
});

test("narrative relationships require the same eligible physical production and two selected cohorts, without leaking source IDs",async()=>{
 const {createHash}=await import("node:crypto"),{narrativeRelationships,projectRelationships}=await import("../src/lib/pilot-narrative-relationships.mjs"),{normalizeD02,projectD02Publication,studentD02Report}=await import("../src/lib/d02-review.mjs");
 const rb={...rubric,areas:[{...rubric.areas[0],taxonomy:"narrative"},{...rubric.areas[1],id:"grammar-area",taxonomy:"grammar"}]};
 const a={...b1,id:"narrative-observation"},c={...a,id:"grammar-observation",areaId:"grammar-area"},n2={...a,id:"narrative-second",startMs:2000,endMs:3000},c2={...c,id:"grammar-second",startMs:2000,endMs:3000};
 const input={goal,rubric:rb,sources,observations:[a,c,n2,c2],interventions:[],cut:99,parameters:{...REFERENCE}},result=evaluate(input);
 const pairs=narrativeRelationships(input,result);assert.equal(pairs.length,1);assert.equal(pairs[0].productionCount,1);assert.equal(pairs[0].supportTaxonomy,"grammar");
 assert.deepEqual(narrativeRelationships({...input,observations:[...input.observations].reverse()},result),pairs);
 for(const patch of [{productionId:"other-physical-production"},{comparisonKey:"different-context"},{sessionId:"other-session"},{sourceSha256:"f".repeat(64)},{startMs:1000,endMs:1500},{phase:"new"}]){
  const observations=[a,{...c,...patch}],i={...input,observations};assert.deepEqual(narrativeRelationships(i,evaluate(i)),[]);
 }
 const cohorts=[pairs[0].narrativeCohort,pairs[0].supportCohort],relationships=[{narrativeCohort:cohorts[0],supportCohort:cohorts[1],interpretation:"Synthetic reviewed relation",limitations:"Coobservation only; not causation."}];
 assert.equal(projectRelationships(relationships,cohorts,input,result)[0].productionCount,1);
 assert.throws(()=>projectRelationships(relationships,[cohorts[0]],input,result),/ambos grupos/);
 assert.throws(()=>projectRelationships([{...relationships[0],supportCohort:"fabricated"}],[cohorts[0],"fabricated"],input,result),/No consta/);
 const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex"),run={id:"run-narrative",request:{goalId:goal.id,rubricId:rb.id},payload:{status:"candidate-teacher-review-required",engine:VERSION,input,inputSha256:hash(input),result,resultSha256:hash(result)}};
 const raw={kind:"publication",goalId:goal.id,rubricId:rb.id,baseId:null,runId:run.id,requestId:"11111111-1111-4111-8111-111111111111",expectedHead:"a".repeat(64),confirm:true,reviewed:true,cohorts,teacherNote:"Synthetic review",nextStep:"Synthetic next",reportFormat:"longitudinal-v1",exercise:"Synthetic exercise",successMeasure:"Comparable task",relationships};
 const req=normalizeD02(raw),payload=projectD02Publication(req,run),student=studentD02Report({publication:{id:"published-relation",request:req,payload,createdAt:"2026-12-06T00:00:00Z"}});
 assert.deepEqual(student.relationships,[{narrativeItem:0,supportItem:1,supportTaxonomy:"grammar",productionCount:1,interpretation:relationships[0].interpretation,limitations:relationships[0].limitations,scope:"reviewed-coobservation-not-causality"}]);
 assert.ok(!JSON.stringify(student).includes("narrativeCohort")&&!JSON.stringify(student).includes("sourceSha256")&&!JSON.stringify(student).includes("grammar-observation"));
 assert.throws(()=>normalizeD02({...raw,relationships:[relationships[0],relationships[0]]}),/duplicadas/);
 assert.throws(()=>normalizeD02({...raw,relationships:[{...relationships[0],limitations:""}]}),/límites/);
 assert.throws(()=>normalizeD02({...raw,reportFormat:undefined}),/longitudinal/);
 const legacy=normalizeD02({...raw,relationships:undefined});assert.ok(!("relationships" in projectD02Publication(legacy,run)));
});

test("published report keeps its immutable cut but pauses on material corrections and unavailable provenance",async()=>{
 const {publicationEvidenceIssues,studentD02Report}=await import("../src/lib/d02-review.mjs");
 const o={...b1,id:"record-old"},history=[{id:o.id,request:{logicalId:"logical-first"},payload:o}],publication={id:"published-cut",request:{kind:"publication",runId:"run-cut"},payload:{}};
 const run={id:"run-cut",payload:{input:{sources,observations:[o]}}};
 assert.deepEqual(publicationEvidenceIssues(publication,run,history,history,sources,[]),[]);
 const newObservation={id:"record-new",request:{logicalId:"logical-new"}};
 assert.deepEqual(publicationEvidenceIssues(publication,run,[...history,newObservation],[...history,newObservation],sources,[]),[]);
 const corrected={id:"record-corrected",request:{logicalId:"logical-first"}};
 const issues=publicationEvidenceIssues(publication,run,[...history,corrected],[corrected],sources,[]);
 assert.deepEqual(issues,[{observationId:o.id,reason:"observation-superseded"}]);
 assert.deepEqual(studentD02Report({publication,publicationIssues:issues}),{status:"review-required"});
 assert.deepEqual(publicationEvidenceIssues(publication,run,history,history,sources.filter(s=>s.id!==o.sourceId),[]),[{observationId:o.id,reason:"source-unavailable"}]);
 const link={analysisReviewId:"review-1",findingId:"finding-1",observed:"Synthetic evidence"};
 const linked={...run,payload:{input:{sources,observations:[{...o,languageEvidence:link}]}}};
 assert.deepEqual(publicationEvidenceIssues(publication,linked,history,history,sources,[link]),[]);
 assert.deepEqual(publicationEvidenceIssues(publication,linked,history,history,sources,[]),[{observationId:o.id,reason:"linguistic-review-superseded"}]);
 assert.deepEqual(publicationEvidenceIssues({request:{kind:"withdraw-publication"}},run,history,history,[],[]),[]);
 assert.deepEqual(studentD02Report({publication:{request:{kind:"withdraw-publication"}},publicationIssues:issues}),{status:"empty"});
});

test("linguistic contract versions and exact input fingerprints preserve legacy replay",async()=>{
 const {normalizeD02,prepareD02}=await import("../src/lib/d02-review.mjs"),{resolveLanguageEvents,buildLanguageResult,LANGUAGE_VERSIONS,LANGUAGE_MODELS,attemptFor}=await import("../src/lib/pilot-language-core.mjs");
 const source={...sources[0],id:"version-original",sessionId:"version-session",mimeType:"audio/wav",sizeBytes:4000},head="a".repeat(64),core={goalId:goal.id,expectedHead:head,requestId:"11111111-1111-4111-8111-111111111111",confirm:true};
 const state={head,goal:{...goal,objectives:[{original:"Synthetic objective"}]},rubric:{id:rubric.id,payload:{areas:rubric.areas}},sources:[source],language:[]};
 const raw={...core,kind:"language-request",operation:"transcribe",sourceId:source.id,authorizationReference:"Synthetic permission",externalProcessing:true,reviewId:null,rubricId:null};
 const claim="22222222-2222-4222-8222-222222222222",a={id:"version-attempt",request:normalizeD02(raw),payload:prepareD02(raw,state,null,{claim})};
 assert.equal(a.payload.algorithmVersion,LANGUAGE_VERSIONS.transcribe);assert.equal(a.payload.model,LANGUAGE_MODELS.transcribe);assert.match(a.payload.inputSha256,/^[a-f0-9]{64}$/);
 const provider={text:"Synthetic phrase",segments:[{start:0,end:1,text:"Synthetic phrase"}],language:"es"};
 const result=buildLanguageResult(a,provider,[]);assert.equal(result.algorithmVersion,a.payload.algorithmVersion);
 const event={id:"version-result",request:normalizeD02({...core,kind:"language-result",attemptId:a.id}),payload:result};
 assert.equal(resolveLanguageEvents([a,event],goal.id).length,2);
 const tampered={...a,payload:{...a.payload,inputSha256:"0".repeat(64)}};
 assert.throws(()=>resolveLanguageEvents([tampered],goal.id),/Huella/);
 const {algorithmVersion,inputSha256,...legacy}=a.payload;void algorithmVersion;void inputSha256;
 const old={...a,payload:legacy};
 const oldResult={...event,payload:buildLanguageResult(old,provider,[])};
 assert.ok(!("algorithmVersion" in oldResult.payload));
 assert.equal(resolveLanguageEvents([old,oldResult],goal.id).length,2);
 assert.equal(attemptFor([old],old.request).id,old.id);
 assert.equal(prepareD02({...core,kind:"language-result",attemptId:a.id},{...state,language:[a]},null,{claim,error:"source-changed"}).algorithmVersion,a.payload.algorithmVersion);
});

test("objective coverage connects active agreed goals to reviewed evidence without pooling cohorts or exposing an old run as current",async()=>{
 const {objectiveCoverage}=await import("../src/lib/pilot-objective-coverage.mjs");
 const g={...goal,objectives:[{original:"Synthetic objective"}]},rb={id:rubric.id,payload:{version:1,areas:rubric.areas.map(a=>({...a,goalIndex:0}))}};
 const alternate={...b2,id:"alternate-comparable",comparisonKey:"another-context",context:"Different reviewed context"};
 const input={goal,rubric,sources,observations:[b1,alternate],interventions:[],cut:99,parameters:{...REFERENCE}},result=evaluate(input);
 const observations=input.observations.map(o=>({id:o.id,payload:o}));
 const state={goal:g,rubric:rb,sources,observations,runs:[{id:"current-run",request:{goalId:g.id,rubricId:rb.id},payload:{input,result,engine:VERSION}}],reviewedFindings:[{criterionId:b1.areaId}],staleFindingObservations:[]};
 const view=objectiveCoverage(state);assert.equal(view.status,"ready");assert.equal(view.goalId,g.id);assert.equal(view.items[0].areas.find(a=>a.criterion===rubric.areas[0].criterion).findings,1);
 const groups=view.items[0].areas.flatMap(a=>a.groups);assert.equal(groups.length,2);assert.ok(groups.every(m=>m.denominator===1));
 const updated=objectiveCoverage({...state,observations:[...observations,{id:"new-observation",payload:b1}]});assert.equal(updated.status,"needs-run");assert.ok(updated.items.every(x=>x.areas.every(a=>a.groups.length===0)));
 const missing=objectiveCoverage({...state,sources:[]});assert.equal(missing.status,"blocked");assert.equal(missing.canCalculate,false);
 assert.equal(objectiveCoverage({...state,staleFindingObservations:[b1.id]}).status,"blocked");
 assert.equal(objectiveCoverage({...state,goal:null}),null);
 assert.equal(objectiveCoverage({...state,rubric:null}).status,"no-rubric");
});


test("private exchange receipts require exact learner, payload, historical source and decision predecessor",async()=>{
 const {exchangeReceiptMatches}=await import("../src/lib/pilot-conversation.mjs");
 const studentId="11111111-1111-4111-8111-111111111111",requestId="22222222-2222-4222-8222-222222222222",common={requestId,sampleId:null};
 const examples=[
  {...common,kind:"word",word:"synthetic",context:"synthetic context"},
  {...common,kind:"vocabulary-entry",author:"owner",term:"palabra sintética",note:"contexto",sourceWordId:"fixture_word"},
  {...common,kind:"feedback",sampleId:"fixture_sample",observation:"observed",nextStep:"next",action:"continue"},
  {...common,kind:"history-feedback",sampleId:"fixture_original",reviewed:true,history:{sessionId:"fixture_session",sequence:1,sha256:"a".repeat(64),startMs:0,endMs:100,speaker:"student",attribution:"teacher-listened"},observation:"observed",nextStep:"next",action:"continue"},
  {...common,kind:"message",sender:"student",text:"synthetic message"},
  {...common,kind:"read-receipt",reader:"owner",messageIds:["fixture_z","fixture_a"]},
  {...common,kind:"plan-decision",planId:"fixture_plan",baseDecisionId:"fixture_base",decision:"request-change",note:"synthetic difficulty"}
 ];
 for(const input of examples){
  const expected={...structuredClone(input),id:"fixture_receipt",studentId,createdAt:"2026-12-07T00:00:00.000Z"};
  if(input.kind==="read-receipt")expected.messageIds.sort();
  assert.equal(exchangeReceiptMatches(input,expected,studentId),true,input.kind);
  assert.equal(exchangeReceiptMatches(input,expected,null),false);
  for(const [field,value] of [["studentId","33333333-3333-4333-8333-333333333333"],["requestId","other"],["sampleId","fixture_other"],["id",""],["createdAt","invalid"],["kind","other"]])assert.equal(exchangeReceiptMatches(input,{...expected,[field]:value},studentId),false,input.kind+":"+field);
  for(const field of Object.keys(input).filter(k=>!["requestId","sampleId","kind"].includes(k))){
   const altered=structuredClone(expected);
   if(field==="history"){for(const key of Object.keys(input.history)){const copy=structuredClone(expected);copy.history[key]=null;assert.equal(exchangeReceiptMatches(input,copy,studentId),false,key);}continue;}
   altered[field]=null;assert.equal(exchangeReceiptMatches(input,altered,studentId),false,input.kind+":"+field);
  }
  if(input.kind==="read-receipt")assert.equal(exchangeReceiptMatches(input,{...expected,messageIds:["fixture_a","fixture_a"]},studentId),false);
 }
});

test("goal receipts preserve exact provenance, date, review, agreement and publication lineage",async()=>{
 const {goalReceiptMatches,goalEventForRequest}=await import("../src/lib/pilot-goal-core.mjs");
 const requestId="33333333-3333-4333-8333-333333333333",common={actor:"owner",id:"fixture_goal",createdAt:"2026-12-08T10:00:00Z",requestId};
 const kinds=["student-statement","teacher-documented","joint-agreement","design-proposal"];
 for(const sourceKind of kinds){
  const content={targetLanguage:"Español",supportLanguage:"Inglés",objectives:[{original:"Narrar historias",task:"Narrar",behavior:"Acción",context:"Contexto",evidence:"Audio",comparison:"Tarea comparable",criterion:"Criterio",provenance:{dimension:"narrative",sourceKind,reference:"Fuente exacta",date:"2026-12-04",priority:"primary"}}]};
  const input={kind:"proposal",requestId,baseId:null,derivedFrom:null,workflow:"reviewed-v1",content};
  const receipt={...structuredClone(input),...common};
  assert.equal(goalReceiptMatches(input,receipt,"owner"),true);
  for(const key of ["reference","sourceKind","date","priority","dimension"]){const changed=structuredClone(receipt);changed.content.objectives[0].provenance[key]="alterado";assert.equal(goalReceiptMatches(input,changed,"owner"),false,key);}
  const changed=structuredClone(receipt);changed.content.objectives[0].original="Otro";assert.equal(goalReceiptMatches(input,changed,"owner"),false);
  assert.equal(goalReceiptMatches(input,{...receipt,baseId:"other_base"},"owner"),false);assert.equal(goalReceiptMatches(input,{...receipt,actor:"student"},"owner"),false);
  const state={proposals:[receipt],agreements:[],versions:[]};assert.equal(goalEventForRequest(state,requestId),receipt);assert.equal(goalEventForRequest(state,"absent"),null);assert.throws(()=>goalEventForRequest({...state,proposals:[receipt,receipt]},requestId));
 }
 for(const fields of [{kind:"review",proposalId:"fixture_goal",note:"Revisado"},{kind:"rejection",proposalId:"fixture_goal",reason:"Revisar"},{kind:"agreement",proposalId:"fixture_goal"},{kind:"publication",proposalId:"fixture_goal",baseId:null,agreementId:"fixture_agreement",agreementReference:""}]){
  const actor=fields.kind==="agreement"?"student":"owner",input={...fields,requestId},receipt={...input,...common,actor};assert.equal(goalReceiptMatches(input,receipt,actor),true);
  for(const key of Object.keys(fields).filter(k=>k!=="kind"))assert.equal(goalReceiptMatches(input,{...receipt,[key]:"wrong"},actor),false,key);
 }
});

test("LAN-43: reviewed written interaction sources preserve exact text, provenance, exclusions and revision lineage without scoring",async()=>{
 const {resolveInteractionCorpus,interactionCandidates,prepareInteractionReview,normalizeInteractionReview}=await import("../src/lib/pilot-interaction-corpus.mjs");
 const studentId="11111111-1111-4111-8111-111111111111",createdAt="2026-12-08T12:00:00Z";
 const record=(id,fields,sha="a".repeat(64))=>({stream:"exchange",recordSha256:sha,event:{id,studentId,createdAt,sampleId:null,...fields}});
 const msg=record("message_student",{kind:"message",sender:"student",text:"Admin. Yo fui al pozo. 😀"});
 const word=record("word_student",{kind:"word",word:"well",context:"Buscaba una palabra",sampleId:"sample_audio"});
 const note=record("decision_student",{kind:"plan-decision",note:"Me costó narrar"});
 const empty=record("empty_decision",{kind:"plan-decision",note:""});
 const teacher=record("message_teacher",{kind:"message",sender:"owner",text:"No atribuir esta frase al alumno"});
 const feedback=record("feedback_teacher",{kind:"feedback",observation:"Teacher wording"});
 const receipt=record("read_receipt",{kind:"read-receipt"});
 const records=[msg,word,note,empty,teacher,feedback,receipt],initial=resolveInteractionCorpus([],records);
 assert.equal(initial.rows.length,4);assert.equal(initial.excluded.length,4);assert.equal(initial.accepted.length,0);
 assert.ok(initial.rows.every(x=>x.status==="pending"));assert.deepEqual(new Set(initial.excluded.map(x=>x.reason)),new Set(["teacher-reference","system-receipt","empty"]));
 assert.throws(()=>interactionCandidates([...records,msg]));assert.throws(()=>interactionCandidates([...records,record("other_student",{kind:"word",studentId:"other",word:"x",context:""})]));
 const core={kind:"interaction-review",requestId:"22222222-2222-4222-8222-222222222222",goalId:null,confirm:true,expectedHead:"0".repeat(64)};
 const request=normalizeInteractionReview({sourceId:msg.event.id,field:"text",sourceSha256:msg.recordSha256,baseId:null,disposition:"production",start:7,end:22,occurredDate:null,reason:"Reviewed original phrase",reviewed:true},core);
 const state={goal:null,interactionCorpus:initial};
 const payload=prepareInteractionReview(request,state);
 assert.equal(payload.scope,"private-written-interaction-not-scored");assert.equal(payload.ingestedAt,createdAt);assert.equal(payload.occurredDate,null);
 const event={id:"review_first",actor:"owner",createdAt,request,payload};
 const resolved=resolveInteractionCorpus([event],records);
 assert.deepEqual(resolved.accepted.map(x=>[x.modality,x.text,x.scope]),[["written",msg.event.text.slice(7,22),"reviewed-production-not-scored"]]);
 assert.equal(resolved.accepted[0].sourceSha256,msg.recordSha256);assert.equal(resolved.accepted[0].reviewId,event.id);
 assert.throws(()=>prepareInteractionReview({...request,sourceSha256:"b".repeat(64)},state));assert.throws(()=>prepareInteractionReview({...request,sourceId:teacher.event.id},state));assert.throws(()=>prepareInteractionReview({...request,start:msg.event.text.length-1,end:msg.event.text.length},state));
 assert.throws(()=>normalizeInteractionReview({...request,reviewed:false},core));assert.throws(()=>normalizeInteractionReview({...request,disposition:"administrative"},core));
 assert.throws(()=>prepareInteractionReview(request,{goal:null,interactionCorpus:resolved}));
 const revision=normalizeInteractionReview({...request,baseId:event.id,disposition:"reference",start:null,end:null,reason:"Revised as a quotation"},core);
 const second={id:"review_second",actor:"owner",createdAt,request:revision,payload:prepareInteractionReview(revision,{goal:null,interactionCorpus:resolved})};
 const revised=resolveInteractionCorpus([event,second],records);assert.equal(revised.accepted.length,0);assert.equal(revised.history.length,2);assert.equal(revised.rows.find(c=>c.sourceId===msg.event.id).status,"reference");
 assert.throws(()=>resolveInteractionCorpus([event,{...second,request:{...second.request,baseId:null}}],records));
 const changed=resolveInteractionCorpus([event],[{...msg,recordSha256:"b".repeat(64)},...records.slice(1)]);assert.equal(changed.accepted.length,0);assert.equal(changed.missing.length,1);
 const missing=resolveInteractionCorpus([event],records.slice(1));assert.equal(missing.accepted.length,0);assert.equal(missing.missing[0].sourceId,msg.event.id);
 const invalid={...event,payload:{...payload,scope:"oral-scored"}};assert.throws(()=>resolveInteractionCorpus([invalid],records));
});

test("LAN-44: private longitudinal source inventory distinguishes occurrence, intake, sessions, derivatives and linked interactions",async()=>{
 const {projectCorpusInventory}=await import("../src/lib/pilot-corpus-inventory.mjs");
 const {resolveInteractionCorpus}=await import("../src/lib/pilot-interaction-corpus.mjs");
 const sha="a".repeat(64),createdAt="2026-12-08T12:00:00Z",session={id:"session_first",sequence:2,recordedAt:"2026-12-01",createdAt,assets:[{id:"asset_first",sha256:sha,slot:"original-1",name:"one"},{id:"asset_second",sha256:sha,slot:"original-2",name:"two"},{id:"asset_derived",sha256:sha,slot:"playback",name:"combined"}]};
 const practice=[{id:"practice_one",sha256:sha,createdAt:"2026-12-02T10:00:00Z",task:"john4-well-v1"},{id:"question_one",sha256:sha,createdAt:"2026-12-03T10:00:00Z",task:"language-question-v1"},{id:"plan_practice",sha256:sha,createdAt,task:"plan-fixture",planAgreementId:"agreement_one"}];
 const sources=[...session.assets.slice(0,2).map(a=>({...a,sessionId:session.id,recordedDate:session.recordedAt,kind:"formal-original"})),{id:practice[0].id,sha256:sha,kind:"practice-original",task:practice[0].task,recordedDate:"2026-11-30",sessionId:"practice-day-2026-11-30"}];
 const mk=(id,fields)=>({stream:"exchange",recordSha256:sha,event:{id,studentId:"fixture",createdAt,sampleId:null,...fields}});
 const interactionCorpus=resolveInteractionCorpus([],[mk("word_linked",{kind:"word",word:"well",context:"",sampleId:practice[0].id}),mk("teacher_message",{kind:"message",sender:"owner",text:"Reference"})]);
 const state={sources,practiceIssues:[{id:"plan_practice"}],interactionCorpus};
 const inv=projectCorpusInventory([session],practice,state);
 assert.deepEqual(inv.counts,{formalSessions:1,formalOriginals:2,derivatives:1,practiceReceipts:3,writtenCandidates:1,nonCandidates:2,total:9,known:4,undated:5,sourceConflicts:1});
 assert.deepEqual(inv.known.map(x=>x.sourceId),["practice_one","asset_first","asset_second","asset_derived"]);assert.equal(inv.known[0].occurredDate,"2026-11-30");assert.equal(inv.known[0].ingestedAt,practice[0].createdAt);assert.equal(inv.known[1].ingestionBasis,"session-manifest");assert.equal(inv.known[3].status,"derivative");assert.equal(inv.undated.find(x=>x.sourceId==="question_one").status,"pending-source");
 const linked=inv.undated.find(x=>x.kind==="interaction-word");assert.equal(linked.relatedSampleId,practice[0].id);assert.equal(linked.modality,"written");assert.equal(linked.status,"pending");assert.equal(inv.undated.find(x=>x.sourceId==="plan_practice").status,"source-conflict");
 assert.deepEqual(projectCorpusInventory([session],practice,{...state,practiceIssues:[{id:"missing_original",reason:"Original no recuperado"}]}).missing,[{key:"practice:missing_original",sourceId:"missing_original",reason:"Original no recuperado"}]);
 assert.throws(()=>projectCorpusInventory([session],[...practice,practice[0]],state));assert.throws(()=>projectCorpusInventory([session],practice,{...state,sources:sources.slice(1)}));
});

test("LAN-81: longitudinal comparison reconciles denominators, preserves small and negative changes and never invents a rate",async()=>{
 const {compareLongitudinalSeries}=await import("../src/lib/d02-longitudinal.mjs");
 const p=(phase,order,successes,denominator)=>({phase,order,successes,difficulties:denominator-successes,denominator});
 const a=[p("base",1,1,4),p("base",2,1,4),p("new",3,3,10),p("followup",4,1,10)];
 const original=JSON.stringify(a),b={successes:2,difficulties:6,denominator:8};
 const q=compareLongitudinalSeries(a,b);assert.deepEqual(q.items.map(x=>[x.phase,x.successes,x.difficulties,x.denominator,x.direction]),[["base",2,6,8,"baseline"],["new",3,7,10,"increase"],["followup",1,9,10,"decrease"]]);
 assert.equal(q.items[1].deltaPoints,5);assert.equal(q.items[1].relativePercent,20);assert.equal(q.items[2].deltaPoints,-15);assert.equal(q.items[2].relativePercent,-60);assert.equal(JSON.stringify(a),original);
 const zero=compareLongitudinalSeries([p("base",1,0,4),p("new",2,1,4)],{successes:0,difficulties:4,denominator:4});
 assert.equal(zero.items[1].deltaPoints,25);assert.equal(zero.items[1].relativePercent,null);assert.equal(zero.items[2].rate,null);assert.equal(zero.items[2].deltaPoints,null);
 const equal=compareLongitudinalSeries([p("base",1,1,2),p("new",2,2,4)],{successes:1,difficulties:1,denominator:2});assert.equal(equal.items[1].direction,"unchanged");assert.equal(equal.items[1].deltaPoints,0);
 const small=compareLongitudinalSeries([p("base",1,500,1000),p("new",2,501,1000)],{successes:500,difficulties:500,denominator:1000});assert.equal(small.items[1].deltaPoints,0.1);assert.equal(small.items[1].direction,"increase");
 for(const bad of [[...a,a[1]],a.slice(1),[...a,p("wrong",5,0,1)],[...a,{...p("new",5,0,1),difficulties:2}],[...a,p("new",5,0,0)]])assert.equal(compareLongitudinalSeries(bad,b),null);
});
