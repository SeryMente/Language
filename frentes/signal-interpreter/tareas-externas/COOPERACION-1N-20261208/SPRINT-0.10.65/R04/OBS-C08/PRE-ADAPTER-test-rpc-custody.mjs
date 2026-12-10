import test from "node:test";
import assert from "node:assert/strict";
import {createRotatingRpcJournal,createRpcCustodian,projectRpcCut,LIMITS} from "./rpc-custody.mjs";
const p="a".repeat(32);
const id=(n,hop="VALIDATE")=>({traceRef:n.toString(16).padStart(32,"0"),hop,ordinal:1});
const clone=x=>structuredClone(x);
function source(processEpoch=p,kind="CLIENT"){let t=0;const j=createRotatingRpcJournal({source:kind,processEpoch,clock:()=>t});return {j,t:x=>{t=x},begin:n=>j.begin(id(n))}}
function mem({initial=null}={}){
 let state=clone(initial),writes=0,loads=0,fail="",admitted=true,gate=null;
 const adapter={load:async()=>{loads++;if(fail==="load")throw Error("load");if(fail==="readback"&&writes>0)return null;return clone(state)},save:async x=>{writes++;if(gate)await gate.promise;if(fail==="save")throw Error("write");state=clone(x);if(fail==="afterwrite")throw Error("uncertain")},admit:()=>admitted};
 return {adapter,stored:()=>clone(state),writes:()=>writes,loads:()=>loads,fail:x=>fail=x,admit:x=>admitted=x,setGate:x=>gate=x};
}
function record(f,n=1){const h=f.begin(n);assert.ok(h);assert.ok(h.mark("BEGIN","UNKNOWN",400));assert.ok(h.close());return h}
function offerAll(c,s){for(const x of s.j.pending())assert.equal(c.offer(x).ok,true)}
async function flush(c,s){offerAll(c,s);const r=await c.drain();for(const a of r.acks)assert.equal(s.j.acknowledge(a),true);return r}
test("record rotation stays bounded and old callback remains live",()=>{
 const f=source(),h=f.begin(1);h.mark("BEGIN","UNKNOWN",400);
 for(let n=2;n<=16;n++)record(f,n);
 const next=f.begin(17);assert.ok(next);f.t(551.4);assert.ok(h.mark("RAW_CALLBACK","LATE"));h.close();
 const cuts=f.j.pending();assert.equal(cuts.length,2);assert.equal(cuts[0].closed,true);assert.equal(cuts[0].journal.rows.at(-1).stage,"RAW_CALLBACK");assert.notEqual(cuts[0].journal.epoch,cuts[1].journal.epoch);assert.equal(cuts[0].processEpoch,cuts[1].processEpoch);assert.equal(cuts[0].journal.dropped,0);
});
test("four unacknowledged segments cause explicit backpressure, no eviction",()=>{
 const f=source();for(let n=1;n<=64;n++)record(f,n);
 assert.equal(f.begin(65),null);assert.equal(f.j.health().processLoss,1);assert.equal(f.j.pending().length,4);assert.ok(f.j.pending().every(c=>c.closed&&c.processLoss===1));
});
test("single readback ACK releases retired segment and admits next without overwrite",async()=>{
 const f=source(),m=mem(),c=createRpcCustodian(m.adapter);
 for(let n=1;n<=64;n++)record(f,n);assert.equal(f.begin(65),null);
 const r=await flush(c,f);assert.equal(r.status,"READBACK_VERIFIED");assert.equal(r.acks.length,4);assert.equal(f.j.health().segments,0);assert.equal(m.writes(),1);
 assert.ok(f.begin(66));assert.equal(f.j.pending()[0].segment,5);assert.equal(m.stored().entries.length,4);
});
test("nonretired segment ACK does not erase live record",async()=>{
 const f=source(),m=mem(),c=createRpcCustodian(m.adapter);const h=f.begin(1);h.mark("BEGIN","UNKNOWN",400);
 await flush(c,f);assert.equal(f.j.pending().length,0);assert.equal(f.j.health().segments,1);f.t(500);h.mark("RAW_CALLBACK","LATE");h.close();f.j.retire();
 const r=await flush(c,f);assert.equal(r.acks[0].closed,true);assert.equal(f.j.health().segments,0);assert.equal(m.stored().entries[0].journal.rows.length,2);
});
test("stale ACK cannot delete newer late callback",async()=>{
 const f=source(),m=mem(),c=createRpcCustodian(m.adapter),h=f.begin(1);h.mark("BEGIN","UNKNOWN",400);offerAll(c,f);const r=await c.drain();
 f.t(551);h.mark("RAW_CALLBACK","LATE");h.close();f.j.retire();assert.equal(f.j.acknowledge(r.acks[0]),false);assert.equal(f.j.pending().length,1);await flush(c,f);assert.equal(f.j.health().segments,0);
});
test("store failure does not acknowledge, data retried",async()=>{
 const f=source(),m=mem(),c=createRpcCustodian(m.adapter);record(f);f.j.retire();offerAll(c,f);m.fail("save");
 const r=await c.drain();assert.equal(r.status,"PERSISTENCE_UNVERIFIED");assert.equal(r.acks.length,0);assert.equal(c.health().pending,1);m.fail("");await flush(c,f);assert.equal(f.j.health().segments,0);
});
test("readback mismatch blocks ack even when save succeeds",async()=>{
 const f=source(),m=mem(),c=createRpcCustodian(m.adapter);record(f);f.j.retire();offerAll(c,f);m.fail("readback");
 const r=await c.drain();assert.equal(r.reason,"READBACK_MISMATCH");assert.equal(r.acks.length,0);m.fail("");const a=await flush(c,f);assert.equal(a.status,"READBACK_VERIFIED");assert.equal(m.writes(),1);
});
test("ambiguous write then worker restart and replay is idempotent",async()=>{
 const f=source(),m=mem();let c=createRpcCustodian(m.adapter);record(f);f.j.retire();offerAll(c,f);m.fail("afterwrite");
 assert.equal((await c.drain()).acks.length,0);m.fail("");c=createRpcCustodian(m.adapter);
 const r=await flush(c,f);assert.equal(r.acks.length,1);assert.equal(m.writes(),1);assert.equal(m.stored().entries.length,1);
});
test("invalid existing ledger is not silently replaced",async()=>{
 const f=source(),m=mem({initial:{schema:"broken",entries:[]}}),c=createRpcCustodian(m.adapter);record(f);offerAll(c,f);const r=await c.drain();
 assert.equal(r.reason,"INVALID_STORED_LEDGER");assert.equal(m.writes(),0);assert.equal(c.health().pending,1);
});
test("concurrent drains single writer, later cut survives ACK of earlier version",async()=>{
 const f=source(),m=mem(),c=createRpcCustodian(m.adapter),h=f.begin(1);h.mark("BEGIN","UNKNOWN",400);offerAll(c,f);
 let release;const promise=new Promise(r=>release=r);m.setGate({promise});const a=c.drain(),b=c.drain();assert.equal(a,b);
 f.t(500);h.mark("RAW_CALLBACK","LATE");h.close();f.j.retire();offerAll(c,f);release();
 const first=await a;assert.equal(first.acks.length,1);assert.equal(f.j.acknowledge(first.acks[0]),false);assert.equal(c.health().pending,1);
 m.setGate(null);const second=await flush(c,f);assert.equal(second.acks.length,1);assert.equal(m.stored().entries[0].journal.rows.length,2);
});
test("no trusted transport admission no write",async()=>{
 const f=source(),m=mem(),c=createRpcCustodian(m.adapter);record(f);m.admit(false);assert.equal(c.offer(f.j.pending()[0]).reason,"SOURCE_NOT_ADMITTED");assert.equal((await c.drain()).status,"EMPTY");assert.equal(m.writes(),0);
});
test("conflicting row rewrite rejected at stored cut",async()=>{
 const f=source(),m=mem(),c=createRpcCustodian(m.adapter);record(f);const x=f.j.pending()[0];c.offer(x);await c.drain();
 const z=clone(x);z.revision++;z.journal.rows[0].monoMs=1;assert.equal(c.offer(z).ok,true);const r=await c.drain();
 assert.equal(r.denied[0].reason,"CONFLICTING_OR_STALE_STORED");assert.equal(r.acks.length,0);assert.equal(m.writes(),1);assert.equal(c.health().pending,0);
});
test("closed segment cannot be reopened or new admission added",async()=>{
 const f=source(),m=mem(),c=createRpcCustodian(m.adapter);record(f);f.j.retire();const x=f.j.pending()[0];c.offer(x);await c.drain();
 const z=clone(x);z.revision++;z.closed=false;z.open=1;c.offer(z);assert.equal((await c.drain()).denied[0].reason,"CONFLICTING_OR_STALE_STORED");
});
test("correlation identity duplicate across segments rejected",async()=>{
 const f=source(),m=mem(),c=createRpcCustodian(m.adapter);record(f);f.j.retire();await flush(c,f);
 const h=f.begin(1);h.mark("BEGIN","UNKNOWN",400);h.close();f.j.retire();offerAll(c,f);
 const r=await c.drain();assert.equal(r.denied[0].reason,"DUPLICATE_IDENTITY_OR_INVALID_LEDGER");assert.equal(r.acks.length,0);
});
test("retention pressure is explicit archive required, no silent deletion",async()=>{
 const f=source(),m=mem(),c=createRpcCustodian(m.adapter);for(let n=1;n<=LIMITS.custodySegments;n++){record(f,n);f.j.retire();await flush(c,f)}
 record(f,17);f.j.retire();offerAll(c,f);const r=await c.drain();assert.equal(r.denied[0].reason,"ARCHIVE_REQUIRED");assert.equal(m.stored().entries.length,16);assert.equal(c.health().pending,1);assert.equal(f.j.health().segments,1);
});
test("queue full rejects ninth distinct cut without deleting accepted eight",()=>{
 const m=mem(),c=createRpcCustodian(m.adapter);for(let n=1;n<=9;n++){const f=source(n.toString(16).padStart(32,"0"));record(f,n);const r=c.offer(f.j.pending()[0]);assert.equal(r.ok,n<=8);if(n===9)assert.equal(r.reason,"QUEUE_FULL")}
 assert.equal(c.health().pending,8);assert.equal(c.health().rejected,1);
});
test("process restart epoch distinct from rotation, cross-process identity not conflated",async()=>{
 const m=mem(),c=createRpcCustodian(m.adapter),a=source("a".repeat(32)),b=source("b".repeat(32));record(a);record(b);await flush(c,a);await flush(c,b);
 assert.equal(m.stored().entries.length,2);assert.notEqual(m.stored().entries[0].processEpoch,m.stored().entries[1].processEpoch);
});
test("abandoned observation records loss, detached close works",()=>{
 const f=source(),h=f.begin(1);h.mark("BEGIN","UNKNOWN",400);const abandon=h.abandon;assert.equal(abandon(),true);f.j.retire();
 assert.equal(f.j.pending()[0].processLoss,1);assert.equal(f.j.pending()[0].closed,true);assert.equal(h.mark("RAW_CALLBACK","LATE"),false);assert.equal(f.j.health().processLoss,2);
});
test("clock rollback across rotated segments fails closed",()=>{
 const f=source();f.t(100);const a=f.begin(1);a.mark("BEGIN","UNKNOWN",500);a.close();f.j.retire();f.t(99);const b=f.begin(2);assert.equal(b.mark("BEGIN","UNKNOWN",499),false);assert.equal(f.j.health().clockBroken,true);assert.equal(f.begin(3),null);
});
test("projection strips raw private payload, rejects epoch tampering",()=>{
 const f=source();record(f);const x=f.j.pending()[0];x.private="SECRET";x.journal.rows[0].text="SECRET";assert.ok(!JSON.stringify(projectRpcCut(x)).includes("SECRET"));x.journal.epoch="f".repeat(32);assert.equal(projectRpcCut(x),null);
});
test("read error does not reset existing ledger",async()=>{
 const f=source(),m=mem(),c=createRpcCustodian(m.adapter);record(f);offerAll(c,f);m.fail("load");assert.equal((await c.drain()).acks.length,0);assert.equal(m.writes(),0);assert.equal(c.health().pending,1);
});
