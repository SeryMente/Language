// R03/OBS C05: offline paired factorial evaluator. Does not collect media,
// run experiments, authenticate external receipts or authorize a delivery.
// Reuses the pinned C01 paired estimator. Input rows are minimized aggregates.
import {pairedContrast} from "./causal-lab.mjs";
import {createHash} from "node:crypto";
import {readFileSync,writeFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
const BASE="6b7d9f50b149dd92cd0b5b73eab538ddaf79ff4d";
const CELLS=["E0H0","E64H0","E65H0","E0H1","E64H1","E65H1"];
const FAMILIES={N0:CELLS,NETWORK:["E0H0N0","E0H0N1","E64H0N0","E64H0N1","E65H0N0","E65H0N1"],OBSERVER:["E65H0ON","E65H0OFF","E65H1ON","E65H1OFF"]};
const DIRECTIONS=["RX","TX"],METRICS=["gapRate","interruptionRate","p95Delay","p99Delay"];
const hash=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const sha=x=>typeof x==="string"&&/^[a-f0-9]{40}$/.test(x);
const n=(x,a=0,b=1e12)=>typeof x==="number"&&Number.isFinite(x)&&x>=a&&x<=b;
const i=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const token=x=>typeof x==="string"&&/^[A-Za-z0-9_.:-]{1,128}$/.test(x);
const ts=x=>typeof x==="string"&&Number.isFinite(Date.parse(x));
const digest=b=>createHash("sha256").update(b).digest("hex");
const deny=reason=>({schema:"si65-c05-factorial-analysis/v1",status:"INDETERMINATE",reason,readiness:"NOT_CERTIFIED",historicCall:"INDETERMINATE"});
function scheduleOk(p,cells){
 if(!p||!Array.isArray(p.blocks)||p.blocks.length<6||p.blocks.length>120||p.blocks.length%cells.length!==0||!i(p.exposureMs,10000,300000)||!i(p.warmupMs,1,300000)||!i(p.recoveryMs,1,300000))return false;
 const seen=new Set(),positions=Object.fromEntries(cells.map(c=>[c,Array(cells.length).fill(0)]));
 for(const b of p.blocks){
  if(!b||!token(b.id)||seen.has(b.id)||!Array.isArray(b.order)||b.order.length!==cells.length||new Set(b.order).size!==cells.length||b.order.some(c=>!cells.includes(c)))return false;
  seen.add(b.id);b.order.forEach((c,j)=>positions[c][j]++);
 }
 return Object.values(positions).every(p=>p.every(x=>x===seen.size/cells.length));
}
function validCalibration(c,p){
 return c&&hash(c.receiptSha256)&&hash(c.sourceSha256)&&ts(c.completedAt)&&Date.parse(c.completedAt)<=Date.parse(p.frozenAt)&&c.independentSource===true&&c.transportScope==="BILATERAL_SYNTHETIC_MEDIA_TRANSPORT"&&c.frameMs===p.frameMs&&n(c.clockMaxErrorMs,0,p.frameMs/2)&&DIRECTIONS.every(d=>{
  const a=c.directions?.[d];return a&&i(a.knownPositive,1,100000)&&a.detectedPositive===a.knownPositive&&i(a.knownNegative,1,100000)&&a.falsePositive===0&&n(a.smallestDetectedGapMs,p.frameMs,p.gapThresholdMs)&&a.silenceControls===true&&a.distortionControls===true;
 });
}
function validPlan(p){
 if(!p||p.schema!=="si65-r03-frozen-factorial/v1"||!["SELFTEST","FIXTURE"].includes(p.mode)||!token(p.runId)||!ts(p.frozenAt)||p.base64!==BASE||!sha(p.candidate65)||p.candidate65===BASE||!hash(p.candidatePackageSha256)||!hash(p.fixtureSha256)||!hash(p.environmentSha256)||!hash(p.admissionSha256)||!hash(p.marginAuthoritySha256)||!token(p.orderSeed)||!i(p.frameMs,1,20)||!i(p.gapThresholdMs,20,1000)||p.gapThresholdMs%p.frameMs!==0||!validCalibration(p.calibration,p)||!METRICS.every(k=>n(p.margins?.[k],Number.EPSILON,1e7))||!n(p.margins?.observerCorePct,Number.EPSILON,100)||!p.phases||!scheduleOk(p.phases.N0,CELLS))return false;
 if(!p.resourceBudget||!i(p.resourceBudget.maxCells,36,2000)||!i(p.resourceBudget.maxRuntimeMs,10000,86400000)||p.resourceBudget.stopRule!=="STOP_ON_BUDGET_OR_INVALID_SOURCE_NO_POSTHOC_EXTENSION")return false;
 let cells=0,budget=0;const blockIds=new Set();
 for(const [family,q] of Object.entries(p.phases)){
  if(!FAMILIES[family]||!scheduleOk(q,FAMILIES[family]))return false;
  for(const b of q.blocks){if(blockIds.has(b.id))return false;blockIds.add(b.id);}
  cells+=q.blocks.length*FAMILIES[family].length;budget+=q.blocks.length*FAMILIES[family].length*(q.exposureMs+q.warmupMs+q.recoveryMs);
 }
 return cells<=p.resourceBudget.maxCells&&budget<=p.resourceBudget.maxRuntimeMs;
}
function metric(r,k){return k==="gapRate"?r.gaps*60000/r.exposureMs:k==="interruptionRate"?r.interruptionMs*60000/r.exposureMs:k==="p95Delay"?r.p95DelayMs:r.p99DelayMs;}
function validMedia(x,exposure,p){
 return x&&x.source==="INDEPENDENT_RECEIVER_SYNTHETIC"&&x.exposureMs===exposure&&i(x.gaps,0,Math.floor(exposure/p.gapThresholdMs))&&i(x.interruptionMs,0,exposure)&&x.interruptionMs>=x.gaps*p.gapThresholdMs&&(x.gaps>0||x.interruptionMs===0)&&i(x.missingFrames,0,Math.ceil(exposure/p.frameMs))&&n(x.p95DelayMs,0,60000)&&n(x.p99DelayMs,x.p95DelayMs,60000)&&n(x.jitterMs,0,60000)&&n(x.distortionRatio,0,1)&&x.expectedSilenceExcluded===true&&x.witnessHealthy===true&&x.sequenceComplete===true&&n(x.alignmentErrorMs,0,p.frameMs/2)&&hash(x.sourceReceiptSha256);
}
function conditionSha(cell,p){
 if(cell.startsWith("E0"))return null;
 if(cell.startsWith("E64"))return p.base64;
 return p.candidate65;
}
function validHost(x){
 return x&&x.source==="INDEPENDENT_NATIVE"&&hash(x.receiptSha256)&&x.coverage==="DIRECT_VALID_INTERVALS"&&n(x.cpuTotalPct,0,100)&&n(x.maxCorePct,0,100)&&n(x.browserCorePct,0,25600)&&n(x.availableMemoryBytes,0,1e15)&&n(x.pageFaultsPerSec,0,1e12)&&n(x.ioLatencyMs,0,60000)&&n(x.observerCorePct,0,25600)&&x.cadenceValid===true;
}
function zeroBound(rows,dir){
 const exposureMin=rows.reduce((s,r)=>s+r.media[dir].exposureMs/60000,0);
 const total=rows.reduce((s,r)=>s+r.media[dir].gaps,0);
 return total===0&&exposureMin>0?{events:0,exposureMin,upper95PerMin:-Math.log(.05)/exposureMin,assumption:"HOMOGENEOUS_INDEPENDENT_POISSON_ONLY; NOT EQUIVALENCE OR RISK ZERO"}:null;
}
function contrast(pairs,margin,options){
 // Preserve signed differences (including difference-in-differences).
 const shifted=pairs.map(x=>{const t=Math.min(0,x.a,x.b);return {...x,a:x.a-t,b:x.b-t}});
 const r=pairedContrast(shifted,{margin,minimumPairs:6,independentBlocks:true,detectorCalibrated:true,preRegistered:true,scope:"FIXTURE"});
 const signs=pairs.map(x=>x.b-x.a);
 return {...r,positiveBlocks:signs.filter(x=>x>0).length,negativeBlocks:signs.filter(x=>x<0).length,noninferiority:r.high===undefined?"NOT_ESTABLISHED":r.high<margin?"UPPER_BELOW_MARGIN_CONDITIONAL":"NOT_ESTABLISHED",limits:"Source validity and block independence require independent audit; no causal classification from estimate alone."};
}
const PAIRS={N0:[["SI64_H0","E0H0","E64H0"],["SI64_H1","E0H1","E64H1"],["HOST_WITHOUT_SI","E0H0","E0H1"],["SI65_H0","E0H0","E65H0"],["SI65_H1","E0H1","E65H1"],["VERSION_DELTA_H0","E64H0","E65H0"],["VERSION_DELTA_H1","E64H1","E65H1"]],
 NETWORK:[["NET_E0","E0H0N0","E0H0N1"],["NET_E64","E64H0N0","E64H0N1"],["NET_E65","E65H0N0","E65H0N1"]],
 OBSERVER:[["OBS_OVERHEAD_H0","E65H0OFF","E65H0ON"],["OBS_OVERHEAD_H1","E65H1OFF","E65H1ON"]]};
export function evaluate(p,d,planSha256){
 if(!hash(planSha256)||!validPlan(p))return deny("INVALID_OR_UNFROZEN_PLAN");
 if(!d||d.schema!=="si65-r03-measured-cells/v1"||d.mode!==p.mode||d.runId!==p.runId||d.planSha256!==planSha256||d.environmentSha256!==p.environmentSha256||!ts(d.startedAt)||Date.parse(d.startedAt)<=Date.parse(p.frozenAt)||!ts(d.finishedAt)||Date.parse(d.finishedAt)<Date.parse(d.startedAt)||Date.parse(d.finishedAt)-Date.parse(d.startedAt)>p.resourceBudget.maxRuntimeMs||!Array.isArray(d.rows)||!hash(d.manifestSha256))return deny("DATA_NOT_BOUND_TO_PLAN");
 const rowKeys=new Set(),sourceKeys=new Set(),byBlock=new Map(),blockIdentities=new Map();
 const runDuration=Date.parse(d.finishedAt)-Date.parse(d.startedAt);
 if(!hash(d.runnerClockReceiptSha256)||!n(d.runnerClockMaxErrorMs,0,p.frameMs/2)||!n(d.runElapsedMonoMs,0,p.resourceBudget.maxRuntimeMs)||Math.abs(d.runElapsedMonoMs-runDuration)>2*d.runnerClockMaxErrorMs+2)return deny("RUN_CLOCK_UNVERIFIED");
 for(const [family,phase] of Object.entries(p.phases))for(const b of phase.blocks)blockIdentities.set(b.id,{family,phase,b});
 const expected=Array.from(blockIdentities.values()).reduce((s,x)=>s+x.b.order.length,0);
 if(d.rows.length!==expected||expected>p.resourceBudget.maxCells)return deny("MISSING_OR_EXTRA_ROWS");
 for(const r of d.rows){
  if(!r||!blockIdentities.has(r.blockId))return deny("UNKNOWN_BLOCK");
  const {family,phase,b}=blockIdentities.get(r.blockId),key=r.blockId+":"+r.cell;
  if(r.family!==family||!i(r.position,0,b.order.length-1)||b.order[r.position]!==r.cell||rowKeys.has(key)||!token(r.fixtureInstance)||!hash(r.cellReceiptSha256)||sourceKeys.has(r.cellReceiptSha256)||r.extensionSha!==conditionSha(r.cell,p)||r.fixtureSha256!==p.fixtureSha256||r.environmentSha256!==p.environmentSha256||r.externalLoadAssigned!==(r.cell.includes("H1")?"H1":"H0")||r.externalLoadVerified!==true||r.networkAssigned!==(r.cell.endsWith("N1")?"N1":"N0")||r.networkVerified!==true||r.observerState!==(family==="OBSERVER"?(r.cell.endsWith("OFF")?"OFF":"ON"):"REFERENCE")||r.warmupMs!==phase.warmupMs||r.recoveryMs!==phase.recoveryMs||r.coverageComplete!==true||r.exclusionReason!==null||!validHost(r.host)||!DIRECTIONS.every(k=>validMedia(r.media?.[k],phase.exposureMs,p)))return deny("CELL_IDENTITY_COVERAGE_OR_SOURCE_INVALID");
  if(![r.startMonoMs,r.measureStartMonoMs,r.measureEndMonoMs,r.endMonoMs].every(x=>n(x,0,d.runElapsedMonoMs))||r.measureStartMonoMs-r.startMonoMs<phase.warmupMs||r.measureEndMonoMs-r.measureStartMonoMs!==phase.exposureMs||r.endMonoMs-r.measureEndMonoMs<phase.recoveryMs)return deny("CELL_WINDOW_INVALID");
  rowKeys.add(key);sourceKeys.add(r.cellReceiptSha256);
  // Receiver receipts and native-source receipts must be unique to the cell.
  for(const s of [r.host.receiptSha256,...DIRECTIONS.map(k=>r.media[k].sourceReceiptSha256)]){if(sourceKeys.has(s))return deny("REUSED_SOURCE_RECEIPT");sourceKeys.add(s);}
  if(!byBlock.has(r.blockId))byBlock.set(r.blockId,new Map());byBlock.get(r.blockId).set(r.cell,r);
 }
 // Enforce actual monotonic schedule across all phases, not merely row labels.
 let previousEnd=0;
 for(const [family,phase] of Object.entries(p.phases))for(const b of phase.blocks)for(const cell of b.order){const r=byBlock.get(b.id).get(cell);if(r.startMonoMs<previousEnd)return deny("CELL_ORDER_OR_OVERLAP");previousEnd=r.endMonoMs;}
 // A fresh fixture instance per measured cell, independently identified.
 if(new Set(d.rows.map(r=>r.fixtureInstance)).size!==expected)return deny("DUPLICATE_FIXTURE_INSTANCE");
 const families={};let repeatedRisk=false,unresolved=false;
 for(const [family,phase] of Object.entries(p.phases)){
  const blocks=phase.blocks.map(b=>({id:b.id,rows:byBlock.get(b.id)})),effects={},zeros={};
  for(const dir of DIRECTIONS){
   const byMetric={};
   for(const k of METRICS){
    const get=(b,cell)=>metric(b.rows.get(cell).media[dir],k),effect={};
    for(const [name,a,b] of PAIRS[family])effect[name]=contrast(blocks.map(x=>({id:x.id,a:get(x,a),b:get(x,b),valid:true,matched:true})),p.margins[k]);
    if(family==="N0")for(const ver of ["64","65"]){
      effect["INTERACTION_"+ver]=contrast(blocks.map(x=>({id:x.id,a:get(x,"E"+ver+"H0")-get(x,"E0H0"),b:get(x,"E"+ver+"H1")-get(x,"E0H1"),valid:true,matched:true})),p.margins[k]);
    }
    for(const [name,v] of Object.entries(effect)){
     if((name.startsWith("VERSION_DELTA")||name.startsWith("OBS_OVERHEAD"))&&k==="gapRate"&&v.positiveBlocks>=2)repeatedRisk=true;
     if((name.startsWith("VERSION_DELTA")||name.startsWith("OBS_OVERHEAD"))&&v.noninferiority!=="UPPER_BELOW_MARGIN_CONDITIONAL")unresolved=true;
    }
    byMetric[k]=effect;
   }
   effects[dir]=byMetric;zeros[dir]=Object.fromEntries(FAMILIES[family].map(c=>[c,zeroBound(blocks.map(b=>b.rows.get(c)),dir)]));
  }
  const nativeEffects={};
  for(const [name,a,b] of PAIRS[family])nativeEffects[name]=Object.fromEntries(["cpuTotalPct","maxCorePct","browserCorePct","observerCorePct"].map(k=>[k,contrast(blocks.map(x=>({id:x.id,a:x.rows.get(a).host[k],b:x.rows.get(b).host[k],valid:true,matched:true})),p.margins.observerCorePct)]));
  if(family==="OBSERVER")for(const r of Object.values(nativeEffects))if(r.observerCorePct.noninferiority!=="UPPER_BELOW_MARGIN_CONDITIONAL")unresolved=true;
  families[family]={blocks:blocks.length,exposureMsPerCell:phase.exposureMs,effects,zeroEventBounds:zeros,nativeEffects};
 }
 const absent=["NETWORK","OBSERVER"].filter(f=>!families[f]);
 const status=repeatedRisk?"REPEATED_ADDITIONAL_GAP_SIGNAL_NO_GO":unresolved||absent.length?"INDETERMINATE":"CONDITIONAL_CONTRASTS_READY_FOR_INDEPENDENT_REVIEW";
 return {schema:"si65-c05-factorial-analysis/v1",status,mode:p.mode,planSha256,runId:p.runId,families,missingPhases:absent,sourceCount:sourceKeys.size,rows:expected,repeatedRisk,unresolved,readiness:"NOT_CERTIFIED",historicCall:"INDETERMINATE",limits:["No automatic attribution to SI, host or network; validate sources, controls, reproduction/ablation and causal pathway independently.","Observed CPU never used to match/filter total SI contrasts; external assignment is the control.","Repeated positive gap differences are a conservative risk signal, not causal proof.","Zero observed gaps have only a model-conditional rate bound; no equivalence.","Conditional interval estimates do not certify natural call, observer overhead or release. Margins and admission must be independently verified."]};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [planPath,dataPath,outPath]=process.argv.slice(2);if(!planPath||!dataPath||!outPath){console.error("usage: node factorial-evaluator.mjs frozen-plan.json measured-cells.json output.json");process.exit(64);}
 const planBytes=readFileSync(planPath),dataBytes=readFileSync(dataPath),p=JSON.parse(planBytes.toString("utf8").replace(/^\uFEFF/,"")),d=JSON.parse(dataBytes.toString("utf8").replace(/^\uFEFF/,""));
 const result={...evaluate(p,d,digest(planBytes)),dataSha256:digest(dataBytes)};
 writeFileSync(outPath,JSON.stringify(result,null,2)+"\n");console.log(result.status);if(result.reason)process.exitCode=2;
}
