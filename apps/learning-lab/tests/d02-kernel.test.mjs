import test from "node:test";
import {createHash} from "node:crypto";
import {exportD02Experiment,verifyD02Experiment} from "../src/lib/d02-experiment-export.mjs";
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

test("D02 private export and independent local replay preserve exact reference and variant",async()=>{
 const input={goal,rubric,sources,interventions:[intervention],observations:[b1,b2,n3,n4],cut:99,parameters:{...REFERENCE}};
 const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex"),result=evaluate(input);
 const payload={status:"candidate-teacher-review-required",engine:VERSION,input,inputSha256:hash(input),result,resultSha256:hash(result)},before=JSON.stringify(payload);
 const raw=await exportD02Experiment(payload,{...REFERENCE,transfer:3}),f=JSON.parse(raw),proof=await verifyD02Experiment(raw);
 assert.equal(proof.status,"verified-local-experiment-not-published");assert.equal(proof.changedGroups,1);assert.equal(proof.parameters.transfer,3);assert.equal(proof.referenceResultSha256,payload.resultSha256);assert.equal(proof.variantResultSha256,hash(f.variantResult));assert.equal(JSON.stringify(payload),before);
 assert.equal(await exportD02Experiment(payload,{...REFERENCE,transfer:3}),raw);
 assert.deepEqual(f.variantResult.measurements,result.measurements);
 assert.equal((await verifyD02Experiment(await exportD02Experiment(payload,{...REFERENCE}))).changedGroups,0);
 assert.ok(!("audio" in f)&&!("credentials" in f));
});
test("D02 export rejects corrupted original, edited envelope and forged rehashed variant",async()=>{
 const hash=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex"),input={goal,rubric,sources,interventions:[],observations:[b1,b2],cut:99,parameters:{...REFERENCE}},result=evaluate(input);
 const p={status:"candidate-teacher-review-required",engine:VERSION,input,inputSha256:hash(input),result,resultSha256:hash(result)};
 await assert.rejects(exportD02Experiment({...p,inputSha256:"0".repeat(64)},REFERENCE),/huella de entrada/);
 await assert.rejects(exportD02Experiment({...p,resultSha256:"0".repeat(64)},REFERENCE),/huella de referencia/);
 const raw=await exportD02Experiment(p,{...REFERENCE,corroborate:3}),f=JSON.parse(raw);f.parameters.corroborate=4;
 await assert.rejects(verifyD02Experiment(JSON.stringify(f)),/huella del archivo/);
 const g=JSON.parse(raw);g.variantResult.candidates[0].state="retention-observed";g.variantResultSha256=hash(g.variantResult);const {envelopeSha256,...body}=g;g.envelopeSha256=hash(body);
 await assert.rejects(verifyD02Experiment(JSON.stringify(g)),/variante no se reproduce/);
 await assert.rejects(verifyD02Experiment(raw.replace("abdf-d02-experiment-v1","abdf-d02-experiment-v9")),/versión/);
 await assert.rejects(verifyD02Experiment("x".repeat(1024*1024+1)),/límite/);
 await assert.rejects(verifyD02Experiment("{"),/inválido/);
});
