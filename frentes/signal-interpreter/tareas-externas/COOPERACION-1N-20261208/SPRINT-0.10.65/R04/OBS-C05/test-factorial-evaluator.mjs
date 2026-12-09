import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {evaluate} from "./factorial-evaluator.mjs";
const h=s=>createHash("sha256").update(String(s)).digest("hex");
const base="6b7d9f50b149dd92cd0b5b73eab538ddaf79ff4d";
const cand="a".repeat(40),cells=["E0H0","E64H0","E65H0","E0H1","E64H1","E65H1"];
const ncell=["E0H0N0","E0H0N1","E64H0N0","E64H0N1","E65H0N0","E65H0N1"],ocell=["E65H0ON","E65H0OFF","E65H1ON","E65H1OFF"];
const phase=(name,arr,count)=>({exposureMs:20000,warmupMs:1000,recoveryMs:1000,blocks:Array.from({length:count},(_,j)=>({id:name+"-"+j,order:arr.map((_,k)=>arr[(j+k)%arr.length])}))});
function make(){
 const plan={schema:"si65-r03-frozen-factorial/v1",mode:"SELFTEST",runId:"synthetic-test-only",frozenAt:"2026-01-01T00:00:00Z",base64:base,candidate65:cand,candidatePackageSha256:h("package"),fixtureSha256:h("fixture"),environmentSha256:h("environment"),admissionSha256:h("synthetic-admission-not-real"),marginAuthoritySha256:h("synthetic-margin-not-real"),orderSeed:"fixture-seed",frameMs:10,gapThresholdMs:20,calibration:{receiptSha256:h("calibration"),sourceSha256:h("calibration source"),completedAt:"2025-12-31T23:00:00Z",independentSource:true,transportScope:"BILATERAL_SYNTHETIC_MEDIA_TRANSPORT",frameMs:10,clockMaxErrorMs:2,directions:Object.fromEntries(["RX","TX"].map(x=>[x,{knownPositive:10,detectedPositive:10,knownNegative:10,falsePositive:0,smallestDetectedGapMs:20,silenceControls:true,distortionControls:true}]))},margins:{gapRate:1,interruptionRate:100,p95Delay:20,p99Delay:30,observerCorePct:2},phases:{N0:phase("primary",cells,6),NETWORK:phase("network",ncell,6),OBSERVER:phase("observer",ocell,8)},resourceBudget:{maxCells:104,maxRuntimeMs:3600000,stopRule:"STOP_ON_BUDGET_OR_INVALID_SOURCE_NO_POSTHOC_EXTENSION"}};
 const data={schema:"si65-r03-measured-cells/v1",mode:plan.mode,runId:plan.runId,planSha256:h(JSON.stringify(plan)),environmentSha256:plan.environmentSha256,startedAt:"2026-01-01T00:01:00Z",finishedAt:"2026-01-01T00:59:00Z",manifestSha256:h("manifest"),rows:[]};
 for(const [family,ph] of Object.entries(plan.phases))for(const [bidx,b] of ph.blocks.entries())for(const [position,cell] of b.order.entries()){
   const key=b.id+cell,noise=(bidx+position)%3,gaps=cell.includes("H1")?2+noise:1+noise;
   const media=Object.fromEntries(["RX","TX"].map(dir=>[dir,{source:"INDEPENDENT_RECEIVER_SYNTHETIC",exposureMs:ph.exposureMs,gaps,interruptionMs:gaps*20,missingFrames:gaps*2,p95DelayMs:50+noise,p99DelayMs:80+noise,jitterMs:3,distortionRatio:0,expectedSilenceExcluded:true,witnessHealthy:true,sequenceComplete:true,alignmentErrorMs:2,sourceReceiptSha256:h(key+dir)}]));
   data.rows.push({blockId:b.id,family,position,cell,fixtureInstance:key,cellReceiptSha256:h(key+"cell"),extensionSha:cell.startsWith("E0")?null:cell.startsWith("E64")?base:cand,fixtureSha256:plan.fixtureSha256,environmentSha256:plan.environmentSha256,externalLoadAssigned:cell.includes("H1")?"H1":"H0",externalLoadVerified:true,networkAssigned:cell.endsWith("N1")?"N1":"N0",networkVerified:true,observerState:family==="OBSERVER"?(cell.endsWith("OFF")?"OFF":"ON"):"REFERENCE",warmupMs:ph.warmupMs,recoveryMs:ph.recoveryMs,coverageComplete:true,exclusionReason:null,host:{source:"INDEPENDENT_NATIVE",receiptSha256:h(key+"native"),coverage:"DIRECT_VALID_INTERVALS",cpuTotalPct:cell.includes("H1")?70+noise:10+noise,maxCorePct:80+noise,browserCorePct:20+noise,availableMemoryBytes:2e9,pageFaultsPerSec:2,ioLatencyMs:1,observerCorePct:1+noise*.1,cadenceValid:true},media});
 }
 data.runnerClockReceiptSha256=h('fixture-runner-clock');data.runnerClockMaxErrorMs=2;data.runElapsedMonoMs=Date.parse(data.finishedAt)-Date.parse(data.startedAt);
 let t=0;for(const r of data.rows){const ph=plan.phases[r.family];r.startMonoMs=t;r.measureStartMonoMs=t+ph.warmupMs;r.measureEndMonoMs=r.measureStartMonoMs+ph.exposureMs;r.endMonoMs=r.measureEndMonoMs+ph.recoveryMs;t=r.endMonoMs;}
 return {plan,data};
}
const calc=f=>evaluate(f.plan,f.data,h(JSON.stringify(f.plan)));
function rejected(name,mut,reason){test(name,()=>{const f=make();mut(f);f.data.planSha256=h(JSON.stringify(f.plan));const r=calc(f);assert.equal(r.reason,reason);assert.equal(r.readiness,"NOT_CERTIFIED")});}
test("full separate 104-cell synthetic fixture, both directions, no real claim",()=>{const f=make(),r=calc(f);assert.equal(r.rows,104);assert.equal(r.sourceCount,416);assert.equal(r.mode,"SELFTEST");assert.equal(r.readiness,"NOT_CERTIFIED");assert.equal(r.historicCall,"INDETERMINATE");assert.ok(r.families.N0.effects.RX.gapRate.INTERACTION_64);assert.ok(r.families.N0.effects.TX.gapRate.INTERACTION_65);assert.ok(r.families.NETWORK.effects.TX.gapRate.NET_E65);assert.ok(r.families.OBSERVER.nativeEffects.OBS_OVERHEAD_H1);});
test("repeated candidate additional gaps blocks, even favorable other metrics",()=>{const f=make();for(const r of f.data.rows.filter(x=>x.family==="N0"&&x.cell==="E65H0")){r.media.TX.gaps+=8;r.media.TX.interruptionMs+=160;}const a=calc(f);assert.equal(a.status,"REPEATED_ADDITIONAL_GAP_SIGNAL_NO_GO");assert.ok(a.families.N0.effects.TX.gapRate.VERSION_DELTA_H0.positiveBlocks>=2);});
test("zero events gives finite conditional bound not equivalence",()=>{const f=make();for(const r of f.data.rows)for(const k of ["RX","TX"])Object.assign(r.media[k],{gaps:0,interruptionMs:0,missingFrames:0});const a=calc(f),z=a.families.N0.zeroEventBounds.RX.E0H0;assert.ok(Math.abs(z.upper95PerMin-(-Math.log(.05)/2))<1e-9);assert.equal(a.families.N0.effects.RX.gapRate.SI64_H0.reason,"ZERO_EVENTS_NOT_PROOF_OF_EQUIVALENCE");assert.equal(a.status,"INDETERMINATE")});
test("load mediation not filtered by total CPU",()=>{const f=make();for(const r of f.data.rows.filter(x=>x.cell==="E64H0"))r.host.cpuTotalPct=99;const a=calc(f);assert.equal(a.rows,104);assert.ok(a.families.N0.nativeEffects.SI64_H0.cpuTotalPct.positiveBlocks===6);});
test("signed interaction retained even if difference negative",()=>{const f=make();for(const r of f.data.rows.filter(x=>x.family==="N0"&&x.cell==="E64H0")){r.media.RX.gaps=10+r.position%2;r.media.RX.interruptionMs=20*r.media.RX.gaps;}const a=calc(f),v=a.families.N0.effects.RX.gapRate.INTERACTION_64;assert.ok(v.negativeBlocks===6);assert.ok(v.estimate<0);});
test("primary phase only explicitly incomplete",()=>{const f=make();delete f.plan.phases.NETWORK;delete f.plan.phases.OBSERVER;f.data.rows=f.data.rows.filter(r=>r.family==="N0");f.data.planSha256=h(JSON.stringify(f.plan));const r=calc(f);assert.equal(r.rows,36);assert.deepEqual(r.missingPhases,["NETWORK","OBSERVER"]);assert.equal(r.readiness,"NOT_CERTIFIED")});
test("data plan hash mismatch",()=>{const f=make();f.data.planSha256=h("different");assert.equal(calc(f).reason,"DATA_NOT_BOUND_TO_PLAN")});
rejected("calibration cannot use digital messageport as media transport",f=>f.plan.calibration.transportScope="MESSAGEPORT","INVALID_OR_UNFROZEN_PLAN");
rejected("failed positive calibration",f=>f.plan.calibration.directions.RX.detectedPositive=9,"INVALID_OR_UNFROZEN_PLAN");
rejected("false positive calibration",f=>f.plan.calibration.directions.TX.falsePositive=1,"INVALID_OR_UNFROZEN_PLAN");
rejected("margin not frozen",f=>delete f.plan.marginAuthoritySha256,"INVALID_OR_UNFROZEN_PLAN");
rejected("insufficient sensitivity",f=>f.plan.calibration.directions.RX.smallestDetectedGapMs=40,"INVALID_OR_UNFROZEN_PLAN");
rejected("clock error exceeds witness resolution",f=>f.plan.calibration.clockMaxErrorMs=6,"INVALID_OR_UNFROZEN_PLAN");
rejected("budget inadequate",f=>f.plan.resourceBudget.maxCells=103,"INVALID_OR_UNFROZEN_PLAN");
rejected("schedule unbalanced",f=>f.plan.phases.N0.blocks[0].order.reverse(),"INVALID_OR_UNFROZEN_PLAN");
rejected("data collected before plan freeze",f=>f.data.startedAt="2025-12-31T22:00:00Z","DATA_NOT_BOUND_TO_PLAN");
rejected("wrong candidate",f=>f.data.rows.find(r=>r.cell==="E65H0").extensionSha="b".repeat(40),"CELL_IDENTITY_COVERAGE_OR_SOURCE_INVALID");
rejected("missing direction",f=>delete f.data.rows[0].media.TX,"CELL_IDENTITY_COVERAGE_OR_SOURCE_INVALID");
rejected("invalid host source",f=>f.data.rows[0].host.cadenceValid=false,"CELL_IDENTITY_COVERAGE_OR_SOURCE_INVALID");
rejected("wrong external assignment",f=>f.data.rows[0].externalLoadAssigned="H1","CELL_IDENTITY_COVERAGE_OR_SOURCE_INVALID");
rejected("incomplete coverage",f=>f.data.rows[0].coverageComplete=false,"CELL_IDENTITY_COVERAGE_OR_SOURCE_INVALID");
rejected("missing cell cannot be silently excluded",f=>f.data.rows.pop(),"MISSING_OR_EXTRA_ROWS");
rejected("duplicated cell",f=>f.data.rows[1]=structuredClone(f.data.rows[0]),"CELL_IDENTITY_COVERAGE_OR_SOURCE_INVALID");
rejected("duplicate fixture",f=>f.data.rows[1].fixtureInstance=f.data.rows[0].fixtureInstance,"DUPLICATE_FIXTURE_INSTANCE");
rejected("reused receiver receipt",f=>f.data.rows[1].media.RX.sourceReceiptSha256=f.data.rows[0].media.RX.sourceReceiptSha256,"REUSED_SOURCE_RECEIPT");
rejected("no 0 for missing latency",f=>f.data.rows[0].media.RX.p95DelayMs=null,"CELL_IDENTITY_COVERAGE_OR_SOURCE_INVALID");
rejected("gap shorter than detection threshold",f=>f.data.rows[0].media.RX.interruptionMs=1,"CELL_IDENTITY_COVERAGE_OR_SOURCE_INVALID");
rejected("planned silence not excluded",f=>f.data.rows[0].media.TX.expectedSilenceExcluded=false,"CELL_IDENTITY_COVERAGE_OR_SOURCE_INVALID");
rejected("network manipulation cannot enter primary",f=>f.data.rows[0].networkAssigned="N1","CELL_IDENTITY_COVERAGE_OR_SOURCE_INVALID");
rejected("runner clock not independently bound",f=>delete f.data.runnerClockReceiptSha256,"RUN_CLOCK_UNVERIFIED");
rejected("UTC and monotonic duration disagree",f=>f.data.runElapsedMonoMs-=100,"RUN_CLOCK_UNVERIFIED");
rejected("short measured cell",f=>f.data.rows[0].measureEndMonoMs--,"CELL_WINDOW_INVALID");
rejected("missing recovery window",f=>f.data.rows[0].endMonoMs--,"CELL_WINDOW_INVALID");
rejected("out-of-order or overlapping cells",f=>{for(const k of ["startMonoMs","measureStartMonoMs","measureEndMonoMs","endMonoMs"])f.data.rows[1][k]-=1;},"CELL_ORDER_OR_OVERLAP");

