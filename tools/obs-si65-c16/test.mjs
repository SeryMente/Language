import fs from "node:fs";import vm from "node:vm";import assert from "node:assert/strict";import {webcrypto} from "node:crypto";import {createSharedRpcCoordinator} from "./shared-rpc-coordinator.mjs";
const raw=fs.readFileSync(process.argv[2],"utf8"),ctx={crypto:webcrypto,TextEncoder};vm.createContext(ctx);vm.runInContext(raw,ctx);const R=ctx.SignalObsRpcRuntime;
const id=n=>n.toString(16).padStart(32,"0"),cp=x=>JSON.parse(JSON.stringify(x));let count=0;
function check(label,v){assert.ok(v,label);count++;console.log("PASS "+label)}
function source(s,e,n=2){let time=0,j=R.createRotatingRpcJournal({source:s,processEpoch:e,clock:()=>++time});
 for(let i=1;i<=n;i++){const h=j.begin({traceRef:id(100+i),hop:"VALIDATE",ordinal:i});h.mark(s==="CLIENT"?"RESOLVED":"RECEIVE","TIMEOUT");h.close();j.retire()}return j}
function setup({delay=false,foreign=false,factoryFail=false}={}){
 let allow=true,ledger=null,created=0,archives=0,fail=false,hold=null,foreignAck=null,admitFn,proofFn;
 const active=new Map();
 const coord=createSharedRpcCoordinator({runtime:R,allowIdle:()=>allow,authorizeBinding:(b,s,e)=>active.get(s+":"+e)===b,authorizedFactory:({admit,releaseProof})=>{
  created++;admitFn=admit;proofFn=releaseProof;if(factoryFail)throw Error("fixture factory failure");
  const c=R.createRpcCustodian({admit,releaseProof,load:async()=>{if(fail)throw Error("storage");if(delay&&hold){const p=hold;hold=null;await p}return cp(ledger)},save:async x=>{ledger=cp(x)},archive:async(x,m)=>{archives++;return {verified:true,sha256:m.sha256,logicalId:m.logicalId,fileId:"fixture-file"}}});
  return {offer:c.offer,drain:async()=>{const r=await c.drain();return foreign&&foreignAck?{...r,acks:[foreignAck,...r.acks]}:r},archiveOne:c.archiveOne};
 }});
 function add(s,e,n=2){const j=source(s,e,n),binding=Object.freeze({}),k=s+":"+e;active.set(k,binding);let proofMode="normal";
 const api=coord.registerSource({source:s,processEpoch:e,binding,currentBinding:()=>active.get(k),readReleaseProof:segment=>proofMode==="forged"?{source:s,processEpoch:e,through:999,basis:"ACKED_PREFIX"}:proofMode==="sent"?{source:s,processEpoch:e,through:2,basis:"SENT_ACK"}:j.health().releasedThrough>=segment?{source:s,processEpoch:e,through:j.health().releasedThrough,basis:"ACKED_PREFIX"}:null});
 return {j,api,binding,k,input:()=>({source:s,processEpoch:e,cuts:j.pending()}),invalidate:()=>active.delete(k),setProof:m=>proofMode=m}}
 return {coord,add,setIdle:v=>allow=v,setFail:v=>fail=v,setHold:p=>hold=p,setForeign:a=>foreignAck=a,stats:()=>({created,archives,ledger}),admit:x=>admitFn(x),proof:x=>proofFn(x),active};
}
let f=setup({foreign:true}),a=f.add("CLIENT",id(1)),w=f.add("WORKER",id(2));check("two sources, no factory before use",a.api&&w.api&&f.stats().created===0);
f.setIdle(false);check("idle denial no storage factory",(await a.api.exchange(a.input())).status==="NOT_ADMITTED"&&f.stats().created===0);f.setIdle(true);
const inputs=a.input();check("foreign source rejected",(await a.api.exchange(w.input())).status==="INVALID_BATCH"&&f.stats().created===0);
const forged={...inputs,cuts:[inputs.cuts[0],inputs.cuts[0]]};check("duplicate segment rejected",(await a.api.exchange(forged)).status==="INVALID_BATCH");
const late=await a.api.exchange({...inputs,cuts:[inputs.cuts[1]]});check("second cut readback",late.acks.length===1&&late.acks[0].segment===2);a.j.acknowledge(late.acks[0]);check("out of order ACK not prefix",a.j.health().releasedThrough===0);
check("raw admission outside private window denied",f.admit(inputs.cuts[0])===false);
check("no prune on sent ACK",(await f.coord.archiveOne()).status==="NO_RELEASE_PROOF_OR_WATERMARK_CAP");
const first=await a.api.exchange(a.input());check("first cut exact ACK",first.acks.length===1&&first.acks[0].segment===1);
check("not archived before actual source receipt",(await f.coord.archiveOne()).status==="NO_RELEASE_PROOF_OR_WATERMARK_CAP");
a.setProof("forged");check("forged too-high confirmation rejected",(await f.coord.archiveOne()).status==="NO_RELEASE_PROOF_OR_WATERMARK_CAP");
a.setProof("sent");check("sent ACK basis denied",(await f.coord.archiveOne()).status==="NO_RELEASE_PROOF_OR_WATERMARK_CAP");
a.setProof("normal");a.j.acknowledge(first.acks[0]);check("confirmed prefix exact",a.j.health().releasedThrough===2);
f.setForeign(first.acks[0]);const wr=await w.api.exchange(w.input());check("demux foreign ACK and one factory",wr.acks.length===2&&wr.acks.every(x=>x.source==="WORKER")&&f.stats().created===1);
check("no worker proof before receipt",await f.proof({source:"WORKER",processEpoch:id(2),segment:1})===null);
for(const v of wr.acks)w.j.acknowledge(v);
check("confirmed worker proof exact",(await f.proof({source:"WORKER",processEpoch:id(2),segment:1})).through===2);
check("archive first confirmed readback",(await f.coord.archiveOne()).status==="ARCHIVED_READBACK_VERIFIED"&&f.stats().archives===1);
a.invalidate();check("revoked source no archive proof",await f.proof({source:"CLIENT",processEpoch:id(1),segment:2})===null);
check("revoked exchange denied",(await a.api.exchange(inputs)).status==="NOT_ADMITTED");a.api.revoke();
check("revoked same binding cannot re-register",f.coord.registerSource({source:"CLIENT",processEpoch:id(1),binding:a.binding,currentBinding:()=>a.binding,readReleaseProof:()=>null})===null);
f=setup({delay:true});a=f.add("CLIENT",id(3));w=f.add("WORKER",id(4));let resume;f.setHold(new Promise(r=>resume=r));
const pending=a.api.exchange(a.input());check("single drain serialization",(await w.api.exchange(w.input())).status==="BUSY"&&(await f.coord.archiveOne()).status==="BUSY");a.invalidate();resume();const rejected=await pending;
check("revocation during readback denies ACK",rejected.acks.length===0&&a.j.health().releasedThrough===0);
check("other source remains independent",(await w.api.exchange(w.input())).acks.length===2);
f=setup();a=f.add("CLIENT",id(5));f.setFail(true);check("persistence failure no ACK",(await a.api.exchange(a.input())).acks.length===0&&a.j.pending().length===2);f.setFail(false);check("retry exact cut recovers",(await a.api.exchange(a.input())).acks.length===2);
f=setup({factoryFail:true});a=f.add("WORKER",id(6));check("factory failure no automatic reinit",(await a.api.exchange(a.input())).acks.length===0&&(await a.api.exchange(a.input())).acks.length===0&&f.stats().created===1);
f=setup();for(let i=1;i<=8;i++)check("bounded source slot "+i,!!f.add("CLIENT",id(100+i),1).api);check("source capacity explicit",f.add("CLIENT",id(200),1).api===null);
console.log("OBS_C16="+JSON.stringify({status:"PASS",assertions:count,scope:"actual C12 runtime, injected synthetic authority and in-memory persistence; no product mounting"}));
