
const obsRuntimeContext={};vm.createContext(obsRuntimeContext);
vm.runInContext(fs.readFileSync("extension/obs-rpc-runtime.js","utf8"),obsRuntimeContext);
const OBS=obsRuntimeContext.SignalObsRpcRuntime;
assert.equal(OBS.buildId,"567a2dcf8c82f2def3aafbe9a77d7b21cf6fd4abe55c7c0f2f1763826f86858e");
const evidence=[],probeCounters={projection:0,identity:0,privacy:0,late:0,missing:0,consistency:0,guard:0};
const sameJSON=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const ref=n=>n.toString(16).padStart(32,"0");
function check(which,condition,label){assert.ok(condition,label);probeCounters[which]++}
function project(source,identity,raw){
 if(!raw)return null;
 const p=OBS.projectC09Summary({source,identity,trace:raw});
 check("projection",!!p,source+" projection");
 check("projection",sameJSON(OBS.reprojectC09Summary(p),p),source+" canonical readback");
 check("identity",p.traceRef===identity.traceRef&&p.hop===identity.hop&&p.ordinal===identity.ordinal,"exact diagnostic identity");
 check("privacy",!Object.hasOwn(p,"requestId")&&!Object.hasOwn(p,"attemptId")&&!Object.hasOwn(p.timing,"workerOriginMs")&&!Object.hasOwn(p.timing,"clientOriginMs"),"owner identifiers/clock origins absent");
 return p;
}
const num=x=>typeof x==="number"&&Number.isFinite(x)&&x>=0;
function describe(identity,client,worker,late){
 const matches=(x,source)=>x&&x.source===source&&x.traceRef===identity.traceRef&&x.hop===identity.hop&&x.ordinal===identity.ordinal;
 if(!matches(client,"CLIENT"))return {status:"CLIENT_UNVERIFIED",rootCause:"INDETERMINATE"};
 if(worker&&!matches(worker,"WORKER"))return {status:"WORKER_IDENTITY_MISMATCH",rootCause:"INDETERMINATE"};
 const t=client.timing,w=worker?.timing;
 const relative=(a,b)=>num(a)&&num(b)&&b>=a?b-a:null;
 if(num(t.startedMonoMs)&&num(t.deadlineMonoMs)&&num(t.budgetMs)&&t.deadlineMonoMs!==t.startedMonoMs+t.budgetMs)return {status:"CLIENT_BUDGET_INCONSISTENT",rootCause:"INDETERMINATE"};
 if(late&&(late.traceRef!==identity.traceRef||late.hop!==identity.hop||late.ordinal!==identity.ordinal||late.startedMonoMs!==t.startedMonoMs||late.deadlineMonoMs!==t.deadlineMonoMs||!num(late.callbackMonoMs)||late.callbackMonoMs<late.deadlineMonoMs))return {status:"LATE_BINDING_UNVERIFIED",rootCause:"INDETERMINATE"};
 const callback=late?.callbackMonoMs??t.callbackMonoMs;
 return {status:"OWNER_REPORTED_PARTIAL",decision:t.outcome,clientBudgetMs:t.budgetMs,clientResolutionMs:relative(t.startedMonoMs,t.finishedMonoMs),timerOvershootMs:num(t.timerFiredMonoMs)&&num(t.deadlineMonoMs)?t.timerFiredMonoMs-t.deadlineMonoMs:null,callbackAfterBudgetMs:num(callback)&&num(t.deadlineMonoMs)?callback-t.deadlineMonoMs:null,workerReceived:!!worker,workerHandlerMs:w?.handlerMs??null,workerStartupMs:w?.startupMs??null,workerResponseReadyMs:w?.responseReadyMs??null,workerRouteProof:w?.pinnedProof?.outcome??null,workerDocumentDurationMs:w?.pinnedProof?.dependencies?.document?.durationMs??null,lateTerminal:late?.terminal??null,crossSourceTransportMs:null,hostCause:"UNKNOWN",rootCause:"INDETERMINATE"};
}
async function observeCase({mode,h,g,requestBindings,auths,validates,releases,clicks}){
 for(let i=0;i<12;i++)await tick();
 const events=h.events().filter(x=>x.payload?.rpcAuthorizeTrace&&["AUTO_ANSWER_AUTHORIZATION_BLOCKED","AUTO_ANSWER_ELIGIBLE"].includes(x.action));
 check("consistency",events.length===auths&&requestBindings.length===auths,mode+" one owner event per request");
 const rows=g.data.signalAutoAnswerDiagnosticsV1?.entries??[];
 const lateRows=h.ctx.runtimeMarker.acLateRpcTrace??[];
 const summaries=[];
 for(let k=0;k<events.length;k++){
  const ev=events[k],bind=requestBindings[k],p=ev.payload;
  check("identity",bind.attemptId===p.attemptId,mode+" fixture attempt binding");
  for(const [hop,raw] of [["AUTHORIZE",p.rpcAuthorizeTrace],["VALIDATE",p.rpcValidateTrace]]){
   if(!raw)continue;
   const identity={traceRef:ref((evidence.length+1)*100+k+1),hop,ordinal:k+1};
   const c=project("CLIENT",identity,raw);
   const terms=rows.filter(x=>x.requestId===bind.requestId&&x.attemptId===bind.attemptId&&x.stage==="SIGNAL_PRESENCE_"+hop&&x.obsRpc);
   check("identity",terms.length<=1,mode+" worker terminal uniqueness "+hop);
   // Only use the worker journal after exact fixture-side identity match;
   // client-returned summaries are a different source, not independent proof.
   const w=terms.length?project("WORKER",identity,terms[0].obsRpc):null;
   const lateMatches=lateRows.filter(x=>x.requestId===bind.requestId&&x.attemptId===bind.attemptId&&x.hop===hop);
   check("identity",lateMatches.length<=1,mode+" late uniqueness");
   const l=lateMatches[0],late=l?{...identity,startedMonoMs:l.startedMonoMs,deadlineMonoMs:l.deadlineMonoMs,callbackMonoMs:l.callbackMonoMs,terminal:l.terminal}:null;
   const d=describe(identity,c,w,late);
   check("consistency",d.status==="OWNER_REPORTED_PARTIAL",mode+" valid partial "+hop);
   check("missing",d.crossSourceTransportMs===null&&d.rootCause==="INDETERMINATE"&&d.hostCause==="UNKNOWN",mode+" no causal inference");
   check("privacy",!JSON.stringify({c,w,d,late}).includes(bind.requestId)&&!JSON.stringify({c,w,d,late}).includes(bind.attemptId),mode+" no raw owner IDs");
   if(!w)check("missing",d.workerHandlerMs===null&&d.workerStartupMs===null,mode+" absent worker is null");
   if(w)check("identity",describe(identity,c,{...w,traceRef:ref(987654)},late).status==="WORKER_IDENTITY_MISMATCH",mode+" mismatch rejected");
   if(late){check("late",d.callbackAfterBudgetMs>=0&&["OK","DENIED"].includes(d.lateTerminal),mode+" late callback recorded");check("late",describe(identity,c,w,{...late,traceRef:ref(987655)}).status==="LATE_BINDING_UNVERIFIED",mode+" wrong late binding denied")}
   summaries.push({hop,ordinal:k+1,decision:d.decision,clientBudgetMs:d.clientBudgetMs,clientResolutionMs:d.clientResolutionMs,callbackAfterBudgetMs:d.callbackAfterBudgetMs,workerReceived:d.workerReceived,workerRouteProof:d.workerRouteProof,lateTerminal:d.lateTerminal});
  }
 }
 const validations=summaries.filter(x=>x.hop==="VALIDATE");
 check("guard",validations.length===validates,mode+" validation coverage");
 if(mode==="timeout-no-reply"){
  check("guard",clicks===1&&auths===2&&releases===1,mode+" bounded fresh retry");
  const first=validations[0];
  check("late",first.decision==="authorization-ipc-timeout"&&first.clientResolutionMs===400&&first.lateTerminal==="OK"&&first.workerReceived===false,mode+" timeout vs missing worker vs late callback");
  check("guard",validations[1].decision==="OK",mode+" new validation verified");
 }
 if(mode==="late-valid"){
  check("guard",clicks===0,mode+" valid late response cannot click");
  check("late",validations[0].decision==="authorization-ipc-timeout"&&validations[0].callbackAfterBudgetMs>=150&&validations[0].lateTerminal==="OK",mode+" late decision evidence");
 }
 if(mode==="withdrawn"||mode==="permanent"||mode==="release-denied"||mode==="rearm"||mode==="late-release"||mode==="repeat"||mode==="scheduler-delayed")check("guard",clicks===0,mode+" denied/unsafe recovery stays denied");
 if(mode==="deadline"||mode==="duplicate")check("guard",clicks===1&&auths===2,mode+" fresh retry");
 evidence.push({mode,clicks,auths,validates,releases,hopCount:summaries.length,workerMissing:summaries.filter(x=>!x.workerReceived).length,lateCount:summaries.filter(x=>x.lateTerminal!==null).length,firstValidation:validations[0]??null});
}
async function finishEvidence(){
 assert.equal(evidence.length,11);
 const all=Object.values(probeCounters).reduce((a,b)=>a+b,0);
 console.log("OBS_C14_EVIDENCE="+JSON.stringify({status:"PASS",ownerCases:evidence.length,assertions:all,counters:probeCounters,summary:evidence,qualification:"Exact AC C09 fixture plus OBS C12-R02 projection; test-side exact request correlation, actual owner-reported fields, virtual delays, independent worker journal when present; no mounted OBS transport, no actual call, no historic root cause, no real audio or Drive."}));
}
