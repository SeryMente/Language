import test from "node:test";
import assert from "node:assert/strict";
import {createRotatingRpcJournal,createRpcCustodian,projectRpcCut} from "./rpc-custody.mjs";
import {projectC09Summary,reprojectC09Summary} from "./ac-c09-summary.mjs";
const ident={traceRef:"a".repeat(32),hop:"VALIDATE",ordinal:1};
function worker(){let t=0;const j=createRotatingRpcJournal({source:"WORKER",processEpoch:"b".repeat(32),clock:()=>t});const h=j.begin(ident);h.mark("RECEIVE");t=150;h.mark("RESPONSE_READY","DENIED");return {j,h}}
const trace={handlerMs:148,startupMs:3,responseReadyMs:150,workerOriginMs:123456789,verificationSource:"PINNED",pinnedProof:{budgetMs:120,elapsedMs:121,deadlineScheduledMs:120,pendingAtStart:0,pendingAtDecision:1,outcome:"DEADLINE_EXCEEDED",tabStartMs:1,tabEndMs:4,tabStatus:"RETURNED",documentStartMs:2,documentStatus:null,documentId:"PRIVATE"}};
test("C09 exact pinned proof preserves missing API end and closed outcome",()=>{
 const x=projectC09Summary({source:"WORKER",identity:ident,trace});assert.equal(x.timing.pinnedProof.outcome,"DEADLINE_EXCEEDED");assert.equal(x.timing.pinnedProof.dependencies.tab.durationMs,3);assert.equal(x.timing.pinnedProof.dependencies.document.durationMs,null);assert.equal(x.timing.pinnedProof.pendingAtDecision,1);assert.equal(x.timing.workerOriginMs,undefined);assert.ok(!JSON.stringify(x).includes("PRIVATE"));
});
test("client C09 snapshot leaves missing timer and raw callback null",()=>{
 const x=projectC09Summary({source:"CLIENT",identity:ident,trace:{startedMonoMs:1000,budgetMs:400,deadlineMonoMs:1400,finishedMonoMs:1551.4,expiredMonoMs:1551.4,outcome:"authorization-ipc-timeout",requestId:"PRIVATE"}});
 assert.equal(x.timing.callbackMonoMs,null);assert.equal(x.timing.timerFiredMonoMs,null);assert.equal(x.timing.outcome,"authorization-ipc-timeout");assert.ok(!JSON.stringify(x).includes("PRIVATE"));
});
test("unknown strings are never exported; invalid duration not converted to zero",()=>{
 const x=projectC09Summary({source:"WORKER",identity:ident,trace:{...trace,pinnedProof:{...trace.pinnedProof,outcome:"PRIVATE",documentStartMs:20,documentEndMs:10,documentStatus:"PRIVATE"}}});
 assert.equal(x.timing.pinnedProof.outcome,"UNKNOWN");assert.equal(x.timing.pinnedProof.dependencies.document.durationMs,null);assert.ok(!JSON.stringify(x).includes("PRIVATE"));
 const z=structuredClone(x);z.timing.pinnedProof.dependencies.document.durationMs=0;assert.equal(reprojectC09Summary(z).timing.pinnedProof.dependencies.document.durationMs,null);
});
test("C09 summary stored with same nonce/hop, no duplicate or separate write",async()=>{
 const {j,h}=worker();assert.equal(h.attachSummary(trace),true);assert.equal(h.attachSummary(trace),false);h.close();j.retire();let store=null,writes=0;
 const c=createRpcCustodian({load:async()=>structuredClone(store),save:async x=>{writes++;store=structuredClone(x)},admit:()=>true});const cut=j.pending()[0];assert.equal(cut.summaries.length,1);assert.equal(cut.summaries[0].traceRef,cut.journal.rows[0].traceRef);
 assert.ok(c.offer(cut).ok);const a=await c.drain();assert.equal(a.acks.length,1);assert.equal(j.acknowledge(a.acks[0]),true);assert.equal(writes,1);assert.equal(store.entries[0].summaries[0].timing.pinnedProof.outcome,"DEADLINE_EXCEEDED");
});
test("reject foreign summary and require actual mark before attachment",()=>{
 const {j,h}=worker();h.attachSummary(trace);const x=j.pending()[0];x.summaries[0].traceRef="f".repeat(32);assert.equal(projectRpcCut(x),null);
 const k=j.begin({...ident,ordinal:2});assert.equal(k.attachSummary(trace),false);
});
test("same admission preserves identity even if caller mutates its object",()=>{
 const raw={...ident},j=createRotatingRpcJournal({source:"WORKER",processEpoch:"b".repeat(32),clock:()=>0});const h=j.begin(raw);h.mark("RECEIVE");raw.traceRef="f".repeat(32);assert.equal(h.attachSummary(trace),true);assert.equal(j.pending()[0].summaries[0].traceRef,ident.traceRef);
});
