// Temporal evidence dossier — no raw text, no production access, no causal classifier.
// Time bounds already calibrated by the independent source; never compare monotonic
// clocks across sources. This module verifies containment and retains uncertainty.
const num=x=>typeof x==="number"&&Number.isFinite(x);
const token=x=>typeof x==="string"&&x.length>0&&x.length<=128;
export const STAGES=["DETECTED","REQUESTED","ELIGIBLE","CLICK_INVOKED","HANDLER","CLICK_RETURNED","TERMINAL"];
export function relation(a,b){
  if(!a||!b||!num(a.lower)||!num(a.upper)||!num(b.lower)||!num(b.upper)||a.lower>a.upper||b.lower>b.upper)return "UNKNOWN";
  if(a.upper<b.lower)return "BEFORE";
  if(b.upper<a.lower)return "AFTER";
  return "OVERLAPPING_BOUNDS";
}
export function joinInterval({scope,interval,events,sourceClock}={}){
  const missing=(reason)=>({status:"UNKNOWN",reason});
  if(!scope||!token(scope.run)||!token(scope.block)||!token(scope.attempt)||!token(scope.doc)||!token(scope.nativeSession)||!token(scope.commit)||!token(scope.phase))return missing("INVALID_SCOPE");
  if(!interval||interval.state!=="VALID_INTERVAL"||interval.run!==scope.run||interval.block!==scope.block||interval.nativeSession!==scope.nativeSession||interval.commit!==scope.commit||interval.phase!==scope.phase||!Number.isSafeInteger(interval.sequence)||interval.sequence<1||!num(interval.lower)||!num(interval.upper)||interval.upper-interval.lower<950||interval.upper-interval.lower>1550||!num(interval.cpuPct)||interval.cpuPct<0||interval.cpuPct>100||!num(interval.maxCorePct)||interval.maxCorePct<0||interval.maxCorePct>100)return missing("INVALID_NATIVE_INTERVAL");
  if(!sourceClock||sourceClock.status!=="OBSERVED_LAB_CLOCK_BOUNDS"||sourceClock.run!==scope.run||sourceClock.block!==scope.block||sourceClock.attempt!==scope.attempt||sourceClock.doc!==scope.doc||sourceClock.commit!==scope.commit||!num(sourceClock.maxWidthMs)||sourceClock.maxWidthMs<0||sourceClock.maxWidthMs>15)return missing("CLOCK_NOT_VERIFIED");
  if(!Array.isArray(events)||events.length!==STAGES.length)return missing("EVENTS_INCOMPLETE");
  const clean=[];
  for(let i=0;i<events.length;i++){
    const e=events[i];
    if(!e||e.phase!==STAGES[i]||e.seq!==i+1||!num(e.mono)||i>0&&e.mono<events[i-1].mono||!num(e.lower)||!num(e.upper)||e.upper<e.lower||e.upper-e.lower>sourceClock.maxWidthMs+0.01||e.lower<interval.lower||e.upper>interval.upper)return missing("EVENT_ORDER_CLOCK_OR_CONTAINMENT");
    clean.push({phase:e.phase,seq:e.seq,relativeLowerMs:e.lower-interval.lower,relativeUpperMs:e.upper-interval.lower,widthMs:e.upper-e.lower});
  }
  const adjacency=events.slice(1).map((b,i)=>({from:events[i].phase,to:b.phase,ordering:relation(events[i],b),sameClockDeltaMs:b.mono-events[i].mono}));
  return {status:"CONTEMPORANEOUS_FIXTURE",cpuPct:interval.cpuPct,maxCorePct:interval.maxCorePct,intervalMs:interval.upper-interval.lower,clockMaxWidthMs:sourceClock.maxWidthMs,events:clean,adjacency,coverage:{hostSystem:"DIRECT_NATIVE_RATE",browserStages:"DIRECT_FIXTURE",processTree:"UNKNOWN",media:"UNKNOWN",network:"UNKNOWN",componentCost:"UNKNOWN",geometry:"UNKNOWN",custody:"UNKNOWN"},causality:"NOT_ESTABLISHED"};
}
export function fromC09(block,record,commit,run){
  const id=record.identity||{},ev=record.evaluation||{},a=record.association||{};
  if(id.commit!==commit||id.runId!==run||id.block!==block.identity?.block||record.condition!==block.condition||record.browser?.documentNonce!==id.documentNonce||record.browser?.attempt!==id.attempt||a.status!=="CONTEMPORANEOUS_INTERVAL")return {status:"UNKNOWN",reason:"C09_IDENTITY_OR_ASSOCIATION"};
  // Native source interval is derived from the actual valid sample and its provider
  // anchor. Require exact contiguous measured interval and association bounds.
  const rows=(block.samples||[]).filter(s=>s.state==="VALID_INTERVAL"&&s.block===id.block&&s.commit===commit&&s.runId===run&&s.condition===block.condition&&s.phase!=="PREFLIGHT");
  const matches=rows.filter(s=>num(s.metrics?.["cpu.totalPct"]?.value)&&Math.abs(s.metrics["cpu.totalPct"].value-a.cpuPct)<1e-9);
  // CPU value is not sufficient identification. Match exact native UTC boundaries too.
  const ft=x=>{try{if(typeof x!=="string"||!/^\d{17,19}$/.test(x))return null;return Number(BigInt(x)-116444736000000000n)/10000;}catch{return null;}};
  const native=matches.filter(s=>{
    // Reproduce the source policy exactly: provider timestamps, not just the
    // collection brackets, determine conservative containment boundaries.
    const prev=(block.samples||[]).filter(p=>p.seq===s.seq-1&&p.session===s.session&&p.segment===s.segment&&p.block===s.block&&p.state==="VALID_INTERVAL"&&p.collectStatus===0);
    if(prev.length!==1||s.phase!=="MEASURED_END"||s.collectStatus!==0||s.seq<5||s.seq>7)return false;
    const p=prev[0],pa=ft(p.currentAfter?.fileTime),cb=ft(s.currentBefore?.fileTime),pt=ft(p.provider),ct=ft(s.provider);
    if(![pa,cb,pt,ct,p.currentAfter?.widthMs,s.currentBefore?.widthMs].every(num)||ct<=pt)return false;
    if(JSON.stringify(p.currentAfter)!==JSON.stringify(s.prevAfter)||JSON.stringify(p.currentBefore)!==JSON.stringify(s.prevBefore))return false;
    // C09 immutable policy: provider tolerance 10ms plus native uncertainty 1ms.
    const lower=Math.max(pa,pt)+11+p.currentAfter.widthMs/2,upper=Math.min(cb,ct)-11-s.currentBefore.widthMs/2;
    return Math.abs(lower-a.lowerEpochMs)<=0.002&&Math.abs(upper-a.upperEpochMs)<=0.002&&s.metrics["cpu.totalPct"].quality==="VALID";
  });
  if(native.length!==1)return {status:"UNKNOWN",reason:"NATIVE_SAMPLE_NOT_UNIQUELY_BOUND"};
  const s=native[0],scope={run,commit,block:id.block,attempt:id.attempt,doc:id.documentNonce,nativeSession:s.session,phase:s.phase};
  const width=Math.max(...(ev.events||[]).map(e=>e.widthMs));
  const result=joinInterval({scope,interval:{state:s.state,run,commit,block:s.block,nativeSession:s.session,phase:s.phase,sequence:s.seq,lower:a.lowerEpochMs,upper:a.upperEpochMs,cpuPct:a.cpuPct,maxCorePct:a.maxCorePct},sourceClock:{status:ev.status,run,commit,block:id.block,attempt:id.attempt,doc:id.documentNonce,maxWidthMs:width},events:(ev.events||[]).map(e=>({phase:e.phase,seq:e.seq,mono:e.monoMs,lower:e.lowerEpochMs,upper:e.upperEpochMs}))});
  return {...result,nativeSequence:s.seq,sourceScope:"OBS-SAT-C09-R2",block:id.block,attempt:id.attempt,condition:block.condition};
}
