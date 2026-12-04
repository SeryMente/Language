import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import assert from "node:assert/strict";
import {observe} from "./consultar-observacion.mjs";
const here=path.dirname(fileURLToPath(import.meta.url)),prior=path.resolve(here,"."),hash=b=>createHash("sha256").update(b).digest("hex"),read=p=>fs.readFileSync(p),j=b=>JSON.parse(b.toString("utf8").replace(/^\uFEFF/,"")),obj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v),arr=Array.isArray,n=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=1e15,int=v=>Number.isSafeInteger(v)&&v>=0,id=v=>typeof v==="string"&&/^[a-f0-9]{64}$/i.test(v),dt=v=>typeof v==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(v)&&Number.isFinite(Date.parse(v))?Date.parse(v):null,iso=v=>new Date(v).toISOString(),round=v=>Math.round(v*1000)/1000;
const readerSha="b4db557f9268b060abeae5b5dcf05e30316126b2a0a1ade3bdd3921acfe02823",contractSha="d57c26cb952627ad18ba234377ee5ea96bc2f099a9bedb8f867950fb14a7d966";
assert.equal(hash(read(path.join(prior,"consultar-observacion.mjs"))),readerSha);assert.equal(hash(read(path.join(prior,"CONTRATO-CAPACIDADES.json"))),contractSha);
const contract=j(read(path.join(prior,"CONTRATO-CAPACIDADES.json"))),known=new Set(contract.knownActions),catalog=j(read(path.join(prior,"CATALOGO-PROCEDENCIA.json")));
const num=(o,k)=>n(o?.[k])?o[k]:null,integer=(o,k)=>int(o?.[k])?o[k]:null,typed=(o,k,v)=>v.includes(o?.[k])?o[k]:null,truth=(o,k)=>typeof o?.[k]==="boolean"?o[k]:null;
const hashes=a=>arr(a)?a.filter(id).map(x=>x.toLowerCase()):[],refs=a=>[...new Set(a)].sort(),route=["CALL","CALL_UNIDENTIFIED","PROFILE","APPOINTMENTS","STATISTICS","SCHEDULED","FINANCE","SELFCHECK","RATING","AUTH","OTHER","OUTSIDE","EXTERNAL"];
const originOf=(o,k)=>id(o?.[k])?o[k].toLowerCase():null;
const limits=Object.freeze({readinessAgeMs:5000,notificationCoverageAgeMs:8000,probeMembershipAgeMs:35000,probeToTopologyPointMs:10000,queueOldestMs:5000,probeBusyMs:8000,syncQueueDepth:2,syncActiveAgeMs:120000,syncSampleAgeMs:120000,syncAckAgeMs:120000,syncBacklog:200,syncSequenceDistance:200});
function point(d,e,cut,projection){
 const bad=[],missing=[],knownFlags=[],lim=(k,threshold)=>{const v=num(d,k);if(v===null){missing.push(k);return null;}if(v>threshold)bad.push(k+"_ABOVE_SOURCE_LIMIT");return v;};
 const b=(k,expected)=>{const v=truth(d,k);if(v===null)missing.push(k);else if(v!==expected)bad.push(k+"_CONTRADICTS_POSITIVE");return v;};
 const sample=num(d,"metaSampleEpochMs"),origin=num(d,"metaWorkerOriginMs"),reported=typed(d,"metaEvidenceState",["DEMONSTRATED_LOCAL","DEGRADED","UNKNOWN","UNAVAILABLE"]);
 const age=sample===null||sample>cut?null:cut-sample;
 if(sample===null||origin===null||sample<origin||sample>cut)missing.push("SAMPLE_CLOCK_DOMAIN");
 if(e.representation==="aggregate")missing.push("AGGREGATE_NOT_INDIVIDUAL_POINT");
 if(projection<8)missing.push("MEMBERSHIP_SCHEMA_NOT_IN_REVISION");
 if(d.metaScopeState!=="COHERENT_POINT_SAMPLE")missing.push("COHERENT_MEMBERSHIP_POINT");
 const tabCount=integer(d,"metaTabCount"),overflow=integer(d,"metaTabOverflow"),rows=arr(d.metaRows)?d.metaRows:[],top=arr(d.topologyRows)?d.topologyRows:[];
 const ids=rows.map(x=>originOf(x,"tabId")),tops=top.map(x=>originOf(x,"tabId"));
 const topCount=integer(d,"topologyTabCount"),topOverflow=integer(d,"topologyRowOverflow"),eligible=integer(d,"metaProbeEligible"),covered=integer(d,"metaProbeCovered");
 if(overflow===null||topOverflow===null||tabCount===null||topCount===null||eligible===null||covered===null)missing.push("SCOPE_COUNTS");
 if((overflow??0)>0||(topOverflow??0)>0||d.metaCacheOverflow===true)bad.push("MEMBERSHIP_OVERFLOW");
 if(!rows.length||rows.length>20||rows.length!==tabCount||top.length!==topCount||ids.some(x=>!x)||tops.some(x=>!x)||refs(ids).length!==ids.length||refs(tops).length!==tops.length||JSON.stringify(refs(ids))!==JSON.stringify(refs(tops))||eligible!==tabCount||covered!==tabCount)missing.push("MEMBERSHIP_NOT_COHERENT_FROM_EXPORTED_ROWS");
 if(d.topologySchema!=="call-topology-v1"||d.topologySnapshotState!=="FRESH_POINT_SAMPLE")missing.push("TOPOLOGY_POINT_NOT_FRESH");
 const topTime=num(d,"topologySnapshotEpochMs"),topOrigin=num(d,"topologyWorkerOriginMs"),topAge=num(d,"topologySnapshotAgeMs");
 if(topOrigin===null||topOrigin!==origin||sample===null||topTime===null||topTime>sample||topTime<origin||topAge===null||sample-topTime>limits.probeMembershipAgeMs)missing.push("TOPOLOGY_CLOCK_OR_AGE");
 if(d.topologyHistoryState==="LOSS_RECORDED"||(num(d,"topologyEventsLost")??0)>0)knownFlags.push("TOPOLOGY_HISTORY_LOSS_REPORTED");
 const scopedRows=rows.slice(0,20).map((r,i)=>{
  const reasons=[],rd=num(r,"readinessAgeMs"),cov=num(r,"coverageAgeMs"),cap=typed(r,"capabilityState",["DEMONSTRATED_LOCAL","DEGRADED","UNKNOWN","UNAVAILABLE"]),notification=typed(r,"notificationCoverage",["FRESH_SAMPLE","INDETERMINATE","UNKNOWN"]);
  if(!ids[i]||!originOf(r,"documentRef")||r.sameDocument!==true||cov===null||cov>limits.notificationCoverageAgeMs||notification!=="FRESH_SAMPLE")reasons.push("NOTIFICATION_POINT_NOT_CORROBORATED");
  if(cap==="DEMONSTRATED_LOCAL"&&(rd===null||rd>limits.readinessAgeMs||r.runtimeFresh!==true||r.preflightValid!==true||!originOf(r,"documentRef")))reasons.push("READINESS_CLAIM_NOT_CORROBORATED");
  if(reasons.length)missing.push(...reasons);
  return {tabId:ids[i],documentRef:originOf(r,"documentRef"),reportedCapability:cap,reportedReason:typed(r,"capabilityReason",["RUNTIME_OR_CLOCK_UNKNOWN","INTENTIONALLY_DISARMED","LOCAL_GUARD_BLOCKED","FRESH_LOCAL_PREDICATES","PREFLIGHT_NOT_FRESH_OR_GENERATION","RUNTIME_ABSENT_AT_PROBE"]),notificationCoverage:notification,readinessAgeMs:rd,coverageAgeMs:cov,sameDocument:truth(r,"sameDocument"),preflightValid:truth(r,"preflightValid"),pointConsistency:reasons.length?"UNCONFIRMED":"NO_CONTRADICTION_IN_EXPORTED_FIELDS",reasons};
 });
 if(d.metaProbeBusy===true){const v=num(d,"metaProbeAgeMs");if(v===null)missing.push("BUSY_PROBE_AGE");else if(v>limits.probeBusyMs)bad.push("PROBE_BUSY_ABOVE_SOURCE_LIMIT");}else if(d.metaProbeBusy!==false)missing.push("PROBE_BUSY_STATE");
 const depth=integer(d,"metaEventQueueDepth"),oldest=num(d,"metaEventQueueOldestMs");
 if(depth===null)missing.push("EVENT_QUEUE_DEPTH");
 if(depth>0&&oldest===null)missing.push("ACTIVE_QUEUE_AGE");else if(oldest!==null&&oldest>limits.queueOldestMs)bad.push("EVENT_QUEUE_OLD_ABOVE_SOURCE_LIMIT");
 const failures=integer(d,"metaSyncFailures");if(failures===null)missing.push("SYNC_FAILURES");else if(failures>0)bad.push("SYNC_FAILURE_REPORTED");
 lim("metaSyncQueueDepth",limits.syncQueueDepth);
 const active=num(d,"metaSyncActiveAgeMs"),syncDepth=integer(d,"metaSyncQueueDepth");if(active!==null&&active>limits.syncActiveAgeMs)bad.push("SYNC_ACTIVE_ABOVE_SOURCE_LIMIT");else if(syncDepth>0&&active===null)missing.push("SYNC_ACTIVE_AGE");
 b("metaLastDbSucceeded",true);b("metaLastRingSucceeded",true);lim("metaSyncSampleAgeMs",limits.syncSampleAgeMs);lim("metaSyncAckAgeMs",limits.syncAckAgeMs);lim("metaSyncBacklog",limits.syncBacklog);const dist=lim("metaSyncSequenceDistance",limits.syncSequenceDistance),ack=integer(d,"metaSyncAckSequence"),hi=integer(d,"metaSequenceHighWater");
 if(ack===null||hi===null||hi<ack||dist===null||hi-ack!==dist)missing.push("ACK_DISTANCE_NOT_RECONCILED");
 if(num(d,"metaSyncBacklog")===0&&dist!==null&&dist>0)bad.push("ZERO_BACKLOG_WITH_POSITIVE_SEQUENCE_DISTANCE");
 if(projection===11){
  const ring=typed(d,"metaRingCustodyState",["TRACKED","RING_ONLY","LEGACY_UNVERIFIED","BLOCKED","BLOCKED_VOLATILE","UNKNOWN"]),proof=typed(d,"metaRetentionProofState",["VERIFIED_LAST_BATCH","PARTIAL_IDENTITY","DEGRADED","UNKNOWN"]);
  const ringOnly=integer(d,"metaRingOnlyCount"),blocked=integer(d,"metaRingBlockedCount"),recorded=integer(d,"metaRetentionProofRecorded"),unbound=integer(d,"metaRetentionProofUnbound");
  lim("metaRingCustodySampleAgeMs",limits.syncSampleAgeMs);
  b("metaRingCustodyDurable",true);
  if(!ring||["UNKNOWN","LEGACY_UNVERIFIED"].includes(ring))missing.push("RING_CUSTODY_UNCORROBORATED");
  else if(["RING_ONLY","BLOCKED","BLOCKED_VOLATILE"].includes(ring))bad.push("RING_CUSTODY_DEGRADED");
  if(ringOnly===null||blocked===null)missing.push("RING_CUSTODY_COUNTS");
  else if(ringOnly>500||(ring==="TRACKED"&&ringOnly!==0)||(ring==="RING_ONLY"&&ringOnly===0))bad.push("RING_CUSTODY_COUNTS_CONTRADICTION");
  if(blocked>0)knownFlags.push("HISTORICAL_RING_BLOCK_REPORTED");
  if(!proof||proof==="UNKNOWN")missing.push("RETENTION_PROOF_UNCORROBORATED");
  else if(["PARTIAL_IDENTITY","DEGRADED"].includes(proof))bad.push("RETENTION_PROOF_DEGRADED");
  if(recorded===null||unbound===null)missing.push("RETENTION_PROOF_COUNTS");
  else if(recorded+unbound>200||(proof==="VERIFIED_LAST_BATCH"&&(recorded===0||unbound!==0))||(proof==="PARTIAL_IDENTITY"&&unbound===0))bad.push("RETENTION_PROOF_COUNTS_CONTRADICTION");
 }

 const status=reported==="DEMONSTRATED_LOCAL"?(bad.length?"REPORTED_POSITIVE_WITH_CONTRADICTION":missing.length?"REPORTED_POSITIVE_UNCORROBORATED":"REPORTED_POSITIVE_CONSISTENT_FIELDS"):reported==="DEGRADED"?"REPORTED_DEGRADED":reported==="UNAVAILABLE"?"REPORTED_UNAVAILABLE":"UNKNOWN";
 return {reported,status,pointAgeAtCutMs:age,sampleTime:sample!==null&&sample<=8640000000000000?iso(sample):null,workerOriginMs:origin,scope:typed(d,"metaScopeState",["COHERENT_POINT_SAMPLE","INDETERMINATE"]),rows:scopedRows,contradictions:refs(bad),missingOrUncorroborated:refs(missing),historyFlags:knownFlags,continuity:"UNKNOWN",transport:"UNKNOWN",acoustic:"UNKNOWN"};
}
function stats(a){if(!a.length)return {samples:0,medianMs:null,p95Ms:null,maxMs:null,maxRef:null};const sorted=a.slice().sort((a,b)=>a.value-b.value),pct=p=>sorted[Math.max(0,Math.ceil(p*sorted.length)-1)].value;return {samples:a.length,medianMs:round(pct(.5)),p95Ms:round(pct(.95)),maxMs:round(sorted.at(-1).value),maxRef:sorted.at(-1).ref};}
const empty=()=>({records:0,representedEvents:0,individualRecords:0,aggregateRecords:0,untimedRecords:0,afterCutRecords:0,sourceUnknownRecords:0,tabDocumentRecords:0,latestSourceMs:null,sourceWindowPoints:[],routeCounts:{}});
function sourceFresh(action,e,d,cut,projection){
 const t=dt(e.timestamp);if(t===null||t>cut)return null;
 if(action==="AUTO_ANSWER_READINESS"){
  if(e.representation==="aggregate")return null;
  if(!originOf(e.correlation,"tabId")||!originOf(e.correlation,"browserDocument"))return null;
  return {source:"AUTO_ANSWER_READINESS",ageAtCutMs:cut-t,withinSourceReadinessWindow:cut-t<=limits.readinessAgeMs,ready:truth(d,"ready"),authorizedProfile:truth(d,"authorizedProfile"),presenceArmed:truth(d,"presenceArmed"),generation:integer(d,"presenceGeneration"),scope:"HISTORICAL_EVENT_ONLY"};
 }
 if(action==="MC_WATCHDOG_COVERAGE"||action==="MC_OBSERVER_HEALTH")return {source:action,ageAtCutMs:cut-t,scope:"REPORTED_WATCHDOG_EVENT_ONLY"};
 return null;
}
export function evaluate(inputs,{kind="AUTHORIZED_SELECTION",asOf}={}){
 const cut=dt(asOf);assert(cut!==null,"EXPLICIT_UTC_CUT_REQUIRED");assert(arr(inputs)&&inputs.every(x=>Buffer.isBuffer(x.bytes)&&id(x.expectedSha256)),"PINNED_BYTES_REQUIRED");
 const base=observe(inputs,{kind});const raw=new Map(inputs.map(x=>{const b=j(x.bytes);return [b.batchId.toLowerCase(),b];}));
 const groups=[];for(const stream of base.streams)for(const vg of stream.versionGroups){
  const channels=Object.fromEntries(contract.channels.map(c=>[c.id,empty()])),metrics={queueWait:[],read:[],previousDb:[],previousRing:[],surfaceRead:[]},prevSeen={previousDb:new Set(),previousRing:new Set()},points=[],docMap=new Map(),primaryFacts=[],unknownFields={queueWaitMissingIndividual:0},warnings=new Set();let individuals=0,aggregates=0;
  for(const b of vg.batches){const r=raw.get(b.batchId);assert(r&&r.events.length===b.evidence.length,"BASE_RAW_JOIN");const factsBySeq=new Map(b.evidence.map(e=>[e.sequenceRanges[0][0],e]));for(const e of r.events){
   const v=factsBySeq.get(e.sequence);assert(v,"SEQUENCE_JOIN");const a=v.action,d=obj(e.details)?e.details:{},cx=obj(d.context)?d.context:{},timestamp=dt(e.timestamp),last=dt(e.representation==="aggregate"?e.lastTimestamp:e.timestamp),ref={batchId:b.batchId,sha256:b.sha256,sequenceRanges:v.sequenceRanges},ag=e.representation==="aggregate",tab=originOf(e.correlation,"tabId"),doc=originOf(e.correlation,"browserDocument"),page=originOf(e.correlation,"pageId"),call=originOf(e.correlation,"callId");
   if(ag)aggregates++;else individuals++;
   for(const k of v.channels){const c=channels[k];c.records++;c.representedEvents+=v.sourceEventCount;if(ag)c.aggregateRecords++;else c.individualRecords++;if(timestamp===null||last===null||last<timestamp)c.untimedRecords++;else if(last>cut)c.afterCutRecords++;else if(c.latestSourceMs===null||last>c.latestSourceMs)c.latestSourceMs=last;if(!catalog.SOURCE_NAMES.includes(e.source))c.sourceUnknownRecords++;if(tab&&doc)c.tabDocumentRecords++;const rc=typed(d,"route",route);if(rc)c.routeCounts[rc]=(c.routeCounts[rc]||0)+v.sourceEventCount;
    const p=sourceFresh(a,e,d,cut,b.projectionRevision);if(p)c.sourceWindowPoints.push({...p,ref,tabId:tab,documentRef:doc});
   }
   if(tab&&(doc||page)){const key=tab+"|"+(doc||page);if(!docMap.has(key))docMap.set(key,{tabId:tab,documentRef:doc,pageId:page,documentIdentity:doc?"BROWSER_DOCUMENT_REPORTED":"PAGE_ID_ONLY",records:0,callRefs:new Set(),routeCounts:{},lastTimestamp:null});const m=docMap.get(key);m.records++;if(call)m.callRefs.add(call);const rt=typed(d,"route",route);if(rt)m.routeCounts[rt]=(m.routeCounts[rt]||0)+v.sourceEventCount;if(last!==null&&(m.lastTimestamp===null||last>m.lastTimestamp))m.lastTimestamp=last;}
   if(!ag){const q=num(cx,"ingestQueueWaitMs"),rr=num(cx,"ingestReadMs");if(q!==null)metrics.queueWait.push({value:q,ref});else unknownFields.queueWaitMissingIndividual++;if(rr!==null)metrics.read.push({value:rr,ref});
    const pseq=integer(cx,"previousPersistedSequence"),wo=num(cx,"ingestWorkerOriginMs");if(pseq!==null&&pseq<e.sequence&&wo!==null)for(const [which,k] of [["previousDb","previousDbWriteMs"],["previousRing","previousRingWriteMs"]]){const z=num(cx,k),key=wo+"|"+pseq;if(z!==null&&!prevSeen[which].has(key)){metrics[which].push({value:z,ref:{...ref,reportedPreviousSequence:pseq}});prevSeen[which].add(key);}}
    if(cx.previousDbSucceeded===false||cx.previousRingSucceeded===false)warnings.add("PERSISTENCE_FAILURE_REPORTED");
    if(v.facts.surfacePoint?.sampleElapsedMs!=null)metrics.surfaceRead.push({value:v.facts.surfacePoint.sampleElapsedMs,ref});
   }
   if(a==="OBSERVABILITY_CAPACITY_SAMPLE"&&d.metaSchema==="capacity-v1")points.push({...point(d,e,cut,b.projectionRevision),ref});
   if(a==="AUTO_ANSWER_READINESS"){primaryFacts.push({ref,action:a,tabId:tab,documentRef:doc,pageId:page,representation:ag?"AGGREGATE":"INDIVIDUAL",ready:truth(d,"ready"),authorizedProfile:truth(d,"authorizedProfile"),configEnabled:truth(d,"configEnabled"),labSafetyLock:truth(d,"labSafetyLock"),presenceArmed:truth(d,"presenceArmed"),presenceGeneration:integer(d,"presenceGeneration"),availability:typed(d,"availability",["online","offline","busy","away","unknown"]),route:typed(d,"route",route),blockedReasons:arr(d.blockedReasons)?d.blockedReasons.filter(x=>catalog.KNOWN_REASONS.includes(x)||["AUTO_ANSWER_DISABLED","AVAILABILITY_UNKNOWN","LAB_SAFETY_LOCK","PRESENCE_CONFIRMATION_REQUIRED","PROFILE_NOT_AUTHORIZED"].includes(x)).slice(0,12):[],unknownBlockedReasonCount:integer(d,"unknownBlockedReasonCount")});}
  }}
  for(const c of Object.values(channels)){c.latestSourceAt=c.latestSourceMs===null?null:iso(c.latestSourceMs);c.ageAtExplicitCutMs=c.latestSourceMs===null?null:cut-c.latestSourceMs;delete c.latestSourceMs;c.status=c.records?"RECORDS_PRESENT_FINITE_SELECTION":"NO_SIGNAL_IN_SUPPLIED_DATA";c.continuousCoverage="UNKNOWN";}
  groups.push({streamId:stream.streamId,reportedVersion:vg.reportedVersion,projectionRevision:vg.projectionRevision,reportedVersionIsActiveSHA:false,sequenceState:stream.sequenceState,selectionGaps:stream.selectionGaps,recordedGaps:stream.recordedGaps,individualRecords:individuals,aggregateRecords:aggregates,channels,documentEvidence:[...docMap.values()].map(x=>({...x,callRefs:refs([...x.callRefs]),lastTimestamp:x.lastTimestamp===null?null:iso(x.lastTimestamp)})),readinessEvidence:primaryFacts,capacityPoints:points,pointHealth:points.length?"POINTS_ONLY":"NO_CAPACITY_SAMPLE_IN_SELECTION",cost:{...Object.fromEntries(Object.entries(metrics).map(([k,v])=>[k,stats(v)])),queueWaitIndividualAbove5000Ms:metrics.queueWait.filter(x=>x.value>5000).length,comparisonOnly:"5 s is existing oldest-queue threshold; per-event wait is a distinct historical quantity; no operational SLA inferred.",...unknownFields,aggregateCostUnobserved:aggregates},reportedWarnings:[...warnings]});
 }
 return {schema:"si-observation-quality-evidence/v1",readerSha256:readerSha,contractSha256:contractSha,originLabel:kind,explicitCut:iso(cut),sourceAuthenticity:base.sourceAuthenticity,selectedBatches:base.selectedBatches,scope:"FINITE_SELECTION_NOT_LIVE",thresholds:limits,groups,liveCoverage:"UNKNOWN",acousticImpact:{interpreter:"UNKNOWN",client:"UNKNOWN"},causalDiagnosis:"OUT_OF_SCOPE",limitations:["Timestamps are source-reported; freshness at a historical explicit cut is not current sensor health.","Reported capacity claims are checked for consistency of exported fields, not independently certified.","Only individual recorded samples contribute to cost distributions; previous write timings deduplicated by worker origin and previous sequence; neither timing proves CPU load or effect on calls.","No evidence of absence from silence or aggregate boundaries; no cross-stream identity linkage.","No raw URLs, text, audio or private labels retained. No browser or network access."]};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const ix=path.resolve(process.argv[2]);assert(fs.statSync(ix).size<=1048576,"INDEX_SIZE");const c=j(read(ix));assert(obj(c)&&arr(c.batches)&&c.batches.length>0&&c.batches.length<=512,"INDEX");let size=0;const inputs=c.batches.map(x=>{assert(obj(x)&&typeof x.path==="string"&&id(x.sha256)&&!(/^[a-z]+:\/\//i.test(x.path)),"PINNED_LOCAL_FILE");const f=path.resolve(path.dirname(ix),x.path),s=fs.statSync(f);assert(s.isFile()&&s.size<=8388608,"BATCH_SIZE");size+=s.size;assert(size<=134217728,"TOTAL_SIZE");return {bytes:read(f),expectedSha256:x.sha256};});process.stdout.write(JSON.stringify(evaluate(inputs,{kind:c.kind,asOf:c.asOf}),null,2)+"\n");}catch(e){const s=String(e?.message||"");process.stderr.write((/^[A-Z0-9_]+$/.test(s)?s:"INPUT_OR_IO_ERROR")+"\n");process.exitCode=1;}
}