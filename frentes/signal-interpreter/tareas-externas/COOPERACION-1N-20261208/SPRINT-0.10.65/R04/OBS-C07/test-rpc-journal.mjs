import test from "node:test";
import assert from "node:assert/strict";
import {createRpcJournal,projectRpcJournal,diagnoseRpc} from "./rpc-journal.mjs";
const id={traceRef:"a".repeat(32),hop:"VALIDATE",ordinal:1},ce="b".repeat(32),we="c".repeat(32);
function journal(source,epoch,capacity=128){
 let t=0;const j=createRpcJournal({source,epoch,clock:()=>t,capacity});
 return {j,time:x=>t=x,handle:(x=id)=>j.begin(x)};
}
function fixture({startup=20,checks=40,route=80,returnWait=20,timer=400,workerStart=10,callback=true,worker=true}={}){
 const c=journal("CLIENT",ce),w=journal("WORKER",we),a=c.handle(),b=w.handle();
 const mark=(j,k,t,stage,out="UNKNOWN",due=null)=>{j.time(t);assert.equal(k.mark(stage,out,due),true,stage)};
 mark(c,a,1000,"BEGIN","UNKNOWN",1400);mark(c,a,1000,"SEND");mark(c,a,1001,"TIMER_ARMED","UNKNOWN",1401);
 const end=workerStart+startup+checks+route,callbackAt=1000+end+returnWait;
 if(worker){
  mark(w,b,workerStart,"RECEIVE");mark(w,b,workerStart,"STARTUP_BEGIN");mark(w,b,workerStart+startup,"STARTUP_END");mark(w,b,workerStart+startup,"HANDLER_ENTER");
  mark(w,b,workerStart+startup,"CHECKS_BEGIN");mark(w,b,workerStart+startup+checks,"CHECKS_END");
  mark(w,b,workerStart+startup+checks,"ROUTE_BEGIN");mark(w,b,end,"ROUTE_END","RECOVERED");
  mark(w,b,end,"RESPONSE_READY","OK");mark(w,b,end,"RESPONSE_SENT","OK");
 }
 if(!callback||callbackAt>=1400){
  if(callback&&callbackAt<1001+timer){
   mark(c,a,callbackAt,"RAW_CALLBACK","LATE");mark(c,a,callbackAt,"DEADLINE_CHECK","TIMEOUT");mark(c,a,callbackAt,"RESOLVED","TIMEOUT");
  }else{
   mark(c,a,1001+timer,"TIMER_FIRED","TIMEOUT");mark(c,a,1001+timer,"RESOLVED","TIMEOUT");
   if(callback)mark(c,a,callbackAt,"RAW_CALLBACK","LATE");
  }
 }else{
  mark(c,a,callbackAt,"RAW_CALLBACK","OK");mark(c,a,callbackAt,"RESOLVED","OK");
 }
 return {identity:id,client:c.j.snapshot(),worker:w.j.snapshot(),calibration:{status:"INDEPENDENT_CLOCK_BOUNDS",receiptSha256:"d".repeat(64),clientEpoch:ce,workerEpoch:we,...id,lower:999,upper:1001}};
}
test("healthy path with separately bounded cross source gaps",()=>{
 const d=diagnoseRpc(fixture());assert.equal(d.ms.workerStartup,20);assert.equal(d.ms.workerChecks,40);assert.equal(d.ms.workerRouteProof,80);
 assert.deepEqual(d.gaps.sendToReceive,{lowerMs:9,upperMs:11});assert.deepEqual(d.gaps.responseSentToCallback,{lowerMs:19,upperMs:21});assert.equal(d.resolved,"OK");assert.equal(d.rootCause,"INDETERMINATE");
});
test("worker startup injection",()=>{const d=diagnoseRpc(fixture({startup:450}));assert.equal(d.resolved,"TIMEOUT");assert.equal(d.ms.workerStartup,450);assert.equal(d.lateCallback,true)});
test("guard checks injection",()=>{const d=diagnoseRpc(fixture({checks:420}));assert.equal(d.ms.workerChecks,420);assert.equal(d.ms.workerStartup,20)});
test("route proof injection",()=>{const d=diagnoseRpc(fixture({route:410}));assert.equal(d.ms.workerRouteProof,410)});
test("outbound dispatch/receive gap injection",()=>{const d=diagnoseRpc(fixture({workerStart:430}));assert.equal(d.gaps.sendToReceive.lowerMs,429);assert.equal(d.ms.workerStartup,20)});
test("return IPC or callback scheduling delay isolated as combined bound",()=>{const d=diagnoseRpc(fixture({returnWait:410}));assert.equal(d.gaps.responseSentToCallback.lowerMs,409);assert.equal(d.resolved,"TIMEOUT")});
test("timer scheduler delay, callback expires first",()=>{const d=diagnoseRpc(fixture({returnWait:401.4,timer:750}));assert.ok(Math.abs(d.ms.clientRtt-551.4)<1e-9);assert.equal(d.ms.timerRelativeToScheduledFire,null);assert.ok(Math.abs(d.ms.deadlineCheckRelativeToBudget-151.4)<1e-9);assert.equal(d.resolved,"TIMEOUT")});
test("late timer and late callback distinct",()=>{const d=diagnoseRpc(fixture({returnWait:700,timer:600}));assert.equal(d.ms.timerRelativeToScheduledFire,200);assert.equal(d.ms.callbackRelativeToBudget,450)});
test("worker terminal recoverable without raw callback",()=>{const d=diagnoseRpc(fixture({callback:false}));assert.equal(d.ms.clientRtt,null);assert.equal(d.ms.workerTotal,140);assert.ok(d.reasons.includes("RAW_CALLBACK_NOT_OBSERVED"))});
test("missing worker is unknown, not zero or proof it never received",()=>{const d=diagnoseRpc(fixture({worker:false,callback:false}));assert.equal(d.ms.workerTotal,null);assert.equal(d.workerCoverage,"UNKNOWN");assert.ok(d.reasons.includes("WORKER_RECEIPT_MISSING"))});
test("no calibration means no cross source subtraction",()=>{const f=fixture();delete f.calibration;const d=diagnoseRpc(f);assert.equal(d.gaps.sendToReceive,null);assert.equal(d.ms.workerStartup,20)});
test("different worker epoch invalidates prior mapping",()=>{const f=fixture();f.worker.epoch="e".repeat(32);assert.equal(diagnoseRpc(f).gaps.sendToReceive,null)});
test("wrong trace or hop cannot join",()=>{const f=fixture();f.worker.rows.forEach(x=>x.hop="AUTHORIZE");assert.equal(diagnoseRpc(f).workerCoverage,"UNKNOWN")});
test("incorrect clock bounds rejected by causal consistency",()=>{const f=fixture();f.calibration.lower=800;f.calibration.upper=801;const d=diagnoseRpc(f);assert.equal(d.gaps.sendToReceive,null);assert.ok(d.reasons.includes("CLOCK_BOUNDS_INCONSISTENT"))});
test("duplicate mark or trace rejected and visible",()=>{const c=journal("CLIENT",ce),a=c.handle();c.time(1);assert.equal(a.mark("BEGIN","UNKNOWN",401),true);assert.equal(a.mark("BEGIN","UNKNOWN",401),false);assert.equal(c.handle(),null);assert.equal(c.j.snapshot().invalid,2)});
test("clock rollback fails closed without inventing a later mark",()=>{const c=journal("CLIENT",ce),a=c.handle();c.time(2);a.mark("BEGIN","UNKNOWN",402);c.time(1);assert.equal(a.mark("SEND"),false);assert.equal(c.j.snapshot().clockBroken,true);assert.equal(c.j.snapshot().sequence,1)});
test("ring overwrite exact sequence and explicit loss",()=>{const c=journal("CLIENT",ce,16);for(let j=1;j<=24;j++){c.time(j);c.handle({...id,ordinal:j}).mark("BEGIN","UNKNOWN",j+400)}const s=projectRpcJournal(c.j.snapshot());assert.equal(s.dropped,8);assert.equal(s.rows.length,16);assert.equal(s.rows[0].seq,9);assert.equal(s.rows.at(-1).seq,24)});
test("tampered sequence and duplicate stages not accepted",()=>{const f=fixture();f.client.rows[0].seq=99;assert.equal(projectRpcJournal(f.client),null);assert.equal(diagnoseRpc(f).status,"INDETERMINATE")});
test("raw identifiers and unexpected text never retained",()=>{const c=journal("CLIENT",ce);const a=c.handle({...id,callId:"PRIVATE_DATA",url:"PRIVATE_DATA"});a.mark("BEGIN","UNKNOWN",400);assert.equal(a.mark("SEND","PRIVATE_DATA"),false);const s=c.j.snapshot();s.rows[0].text="PRIVATE_DATA";assert.ok(!JSON.stringify(projectRpcJournal(s)).includes("PRIVATE_DATA"))});
test("stage order anomaly explicit, no negative duration",()=>{const f=fixture();const a=f.worker.rows.find(x=>x.stage==="ROUTE_BEGIN"),b=f.worker.rows.find(x=>x.stage==="ROUTE_END");[a.stage,b.stage]=[b.stage,a.stage];const d=diagnoseRpc(f);assert.equal(d.ms.workerRouteProof,null);assert.ok(d.reasons.includes("STAGE_ORDER_INVALID"))});
test("simultaneous delay causes kept separate, not assigned by heuristic",()=>{const d=diagnoseRpc(fixture({startup:250,checks:140,route:100,returnWait:170,timer:490}));assert.equal(d.ms.workerStartup,250);assert.equal(d.ms.workerChecks,140);assert.equal(d.ms.workerRouteProof,100);assert.equal(d.gaps.responseSentToCallback.lowerMs,169);assert.equal(d.rootCause,"INDETERMINATE")});
test("journal admission cap explicit; does not grow without bound",()=>{const c=journal("CLIENT",ce);for(let j=1;j<=256;j++){assert.ok(c.handle({...id,ordinal:j}));}assert.equal(c.handle({...id,traceRef:"f".repeat(32)}),null);assert.equal(c.j.snapshot().invalid,1)});
