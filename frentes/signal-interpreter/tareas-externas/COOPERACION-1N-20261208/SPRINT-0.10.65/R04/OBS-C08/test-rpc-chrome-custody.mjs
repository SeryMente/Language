import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import {createRotatingRpcJournal} from "./rpc-custody.mjs";
import {createChromeRpcCustodian,KEY} from "./rpc-chrome-custody.mjs";
function fixture(){let t=0;const j=createRotatingRpcJournal({source:"WORKER",processEpoch:"f".repeat(32),clock:()=>t});const h=j.begin({traceRef:"a".repeat(32),hop:"VALIDATE",ordinal:1});h.mark("RECEIVE");t=551.4;h.mark("RESPONSE_READY","DENIED");return {j,h}}
test("Chrome adapter only uses dedicated key, does not read other settings",async()=>{
 const {j}=fixture();let data={unrelated:"unchanged"},reads=0,writes=0;const storage={async get(keys){reads++;assert.deepEqual(keys,[KEY]);return Object.hasOwn(data,KEY)?{[KEY]:structuredClone(data[KEY])}:{}},async set(v){writes++;assert.deepEqual(Object.keys(v),[KEY]);data={...data,...structuredClone(v)}}};
 const c=createChromeRpcCustodian({storage,admit:()=>true});assert.equal(c.offer(j.pending()[0]).ok,true);assert.equal((await c.drain()).acks.length,1);assert.equal(reads,2);assert.equal(writes,1);assert.equal(data.unrelated,"unchanged");
});
test("present null is corrupted data, not absence",async()=>{
 const {j}=fixture();let writes=0;const c=createChromeRpcCustodian({storage:{async get(){return {[KEY]:null}},async set(){writes++}},admit:()=>true});c.offer(j.pending()[0]);const a=await c.drain();assert.equal(a.status,"PERSISTENCE_UNVERIFIED");assert.equal(writes,0);
});
test("two actual subprocesses recover exact prior persisted prefix and late mark",()=>{
 const dir=mkdtempSync(join(tmpdir(),"si65-rpc-c08-"));try{
  const {j,h}=fixture(),store=join(dir,"store.json"),cut=join(dir,"cut.json"),ack=join(dir,"ack.json");
  writeFileSync(cut,JSON.stringify(j.pending()[0]));
  const worker=fileURLToPath(new URL("./fixture-file-worker.mjs",import.meta.url));
  let r=spawnSync(process.execPath,[worker,store,cut,ack],{encoding:"utf8",timeout:10000});assert.equal(r.status,0,r.stderr);
  const a=JSON.parse(readFileSync(ack,"utf8"));assert.equal(j.acknowledge(a.acks[0]),true);
  h.mark("RESPONSE_SENT","DENIED");h.close();j.retire();writeFileSync(cut,JSON.stringify(j.pending()[0]));
  r=spawnSync(process.execPath,[worker,store,cut,ack],{encoding:"utf8",timeout:10000});assert.equal(r.status,0,r.stderr);
  const b=JSON.parse(readFileSync(ack,"utf8"));assert.equal(j.acknowledge(b.acks[0]),true);
  const ledger=JSON.parse(readFileSync(store,"utf8"))[KEY];assert.equal(ledger.entries.length,1);assert.deepEqual(ledger.entries[0].journal.rows.map(x=>x.stage),["RECEIVE","RESPONSE_READY","RESPONSE_SENT"]);assert.equal(ledger.entries[0].closed,true);
 }finally{rmSync(dir,{recursive:true,force:true})}
});
