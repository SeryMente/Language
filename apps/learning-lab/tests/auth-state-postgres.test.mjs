import test,{before,after} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {makeAuthState,seedAuthState,parseAuthStateConfig} from "../src/lib/auth-state.ts";
import {createAuthPool} from "../src/lib/auth-db.ts";
import {initializeFixture,installContactFixture,installProfileFixture,secret,owner,student,studentKey,config,scope,fixtureRuntimePool} from "./fixtures/auth-db-fixture.mjs";
const hash=n=>"scrypt2$"+"1".repeat(32)+"$"+String(n).repeat(128);
let pool,runtime,other;
before(async()=>{pool=await initializeFixture({includeContact:false});runtime=fixtureRuntimePool();other=fixtureRuntimePool();});
after(async()=>{await other?.end();await runtime?.end();await pool?.end();});
const state=()=>makeAuthState(runtime,config,secret);
const secondary=()=>makeAuthState(other,config,secret);
async function resetBudgets(){await pool.query("DELETE FROM abdf_auth_v2.budget WHERE scope_tag=$1",[scope]);}
test("base auth schema supports rotation and recovery before optional contact migration; change fails closed",async()=>{
 // This fixture intentionally mirrors the base schema without the optional
 // contact columns. All transient credential changes occur inside a rolled-back
 // isolated test transaction; the later contact tests use the normal migration.
 const client=await runtime.connect();
 try{
  const cols=await pool.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema='abdf_auth_v2' AND table_name='credential' AND column_name LIKE 'contact_%'");
  assert.equal(cols.rows[0].n,0);
  await client.query("BEGIN");
  const s=makeAuthState(client,config,secret);
  assert.equal(await s.contact("owner"),owner.email);
  assert.equal((await s.resolveEffective("student","student@example.test")).key,studentKey);
  assert.equal(await s.allow("login","192.0.2.91",owner.username,"owner"),true);
  const t=await s.issue("owner",owner);assert.ok(t?.token);
  assert.equal((await s.find(t.token)).key,"owner");
  const rotated=await s.rotate("owner",owner,owner,hash(9),t.token);
  assert.equal(rotated.passwordHash,hash(9));assert.equal(rotated.forcePasswordChange,false);
  assert.equal(await s.find(t.token),null);
  await assert.rejects(s.issueContact("owner",owner,rotated,"new-owner@example.test"),e=>e?.code==="42703");
 }finally{
  try{await client.query("ROLLBACK");}finally{client.release();}
  await installContactFixture(pool);
 }
 assert.deepEqual(await secondary().active("owner",owner),owner);
 assert.equal(await secondary().contact("owner"),owner.email);
 const cols=await pool.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_schema='abdf_auth_v2' AND table_name='credential' AND column_name LIKE 'contact_%'");
 assert.equal(cols.rows[0].n,7);
});
test("fresh connections read same baseline; existing account identities and role separation preserved",async()=>{
 assert.deepEqual(await state().active("owner",owner),owner);
 assert.deepEqual(await secondary().active(studentKey,student),student);
 assert.equal(state().resolve("owner",student.username),null);
 assert.equal(state().resolve("student","student@example.test").key,studentKey);
 await assert.rejects(state().active("owner",{...owner,passwordHash:hash(5)}));
});
test("atomic rate counters hold under parallel independent connections, reset after window",async()=>{
 await resetBudgets();
 const results=await Promise.all(Array.from({length:20},(_,i)=>(i%2?state():secondary()).allow("login","192.0.2.1",owner.username,"owner")));
 assert.equal(results.filter(Boolean).length,8);
 assert.equal(await secondary().allow("login","192.0.2.1",owner.username,"owner"),false);
 await pool.query("UPDATE abdf_auth_v2.budget SET window_start=clock_timestamp()-interval '16 minutes' WHERE scope_tag=$1",[scope]);
 assert.equal(await state().allow("login","192.0.2.1",owner.username,"owner"),true);
});
test("known recovery issue stores only hash, replaces older token, and enforces per-account budget",async()=>{
 await resetBudgets();
 const a=await state().issue("owner",owner),b=await secondary().issue("owner",owner);
 assert.equal(a.token.length,43);assert.equal(b.email,owner.email);assert.equal(await state().find(a.token),null);
 assert.equal((await secondary().find(b.token)).key,"owner");
 assert.equal(await state().issue("owner",owner),null);
 const r=await pool.query("SELECT reset_digest FROM abdf_auth_v2.credential WHERE scope_tag=$1 AND account_key='owner'",[scope]);
 assert.equal(r.rows[0].reset_digest,createHash("sha256").update(b.token).digest("hex"));
 assert.notEqual(r.rows[0].reset_digest,b.token);
 await pool.query("UPDATE abdf_auth_v2.credential SET reset_expires=clock_timestamp()-interval '1 second' WHERE scope_tag=$1 AND account_key='owner'",[scope]);
 assert.equal(await state().find(b.token),null);
 await assert.rejects(state().rotate("owner",owner,owner,hash(3),b.token));
});
test("one concurrent password reset wins across two independent pools; tokens consumed and other role untouched",async()=>{
 await resetBudgets();
 const t=await state().issue("owner",owner);
 const r=await Promise.allSettled([state().rotate("owner",owner,owner,hash(3),t.token),secondary().rotate("owner",owner,owner,hash(4),t.token)]);
 assert.equal(r.filter(x=>x.status==="fulfilled").length,1);
 const current=await secondary().active("owner",owner);
 assert.equal(current.forcePasswordChange,false);assert.ok([hash(3),hash(4)].includes(current.passwordHash));
 assert.equal(await state().find(t.token),null);await assert.rejects(state().rotate("owner",owner,owner,hash(5),t.token));
 assert.deepEqual(await state().active(studentKey,student),student);
});
test("normal rotation competes with recovery and cannot use obsolete credential",async()=>{
 await resetBudgets();const t=await state().issue(studentKey,student);
 const results=await Promise.allSettled([state().rotate(studentKey,student,student,hash(5),t.token),secondary().rotate(studentKey,student,student,hash(6))]);
 assert.equal(results.filter(x=>x.status==="fulfilled").length,1);assert.equal(await state().find(t.token),null);
 await assert.rejects(secondary().rotate(studentKey,student,student,hash(7)));
});
test("unknown or high-cardinality attempts cannot create credential rows or exhaust permanent state",async()=>{
 await resetBudgets();
 const before=await pool.query("SELECT count(*)::int AS n FROM abdf_auth_v2.credential");
 for(let round=0;round<5;round++){
  await pool.query("UPDATE abdf_auth_v2.budget SET window_start=clock_timestamp()-interval '16 minutes' WHERE scope_tag=$1",[scope]);
  await Promise.all(Array.from({length:70},(_,i)=>state().allow("recover","192.0.2."+(i+1))));
 }
 const after=await pool.query("SELECT count(*)::int AS n FROM abdf_auth_v2.credential");
 assert.equal(after.rows[0].n,before.rows[0].n);assert.equal(after.rows[0].n,2);
 const rate=await pool.query("SELECT count(*)::int AS n FROM abdf_auth_v2.budget");
 assert.ok(rate.rows[0].n<=9*2048);
 assert.ok((await state().active("owner",owner)).passwordHash);
 await pool.query("UPDATE abdf_auth_v2.budget SET window_start=clock_timestamp()-interval '16 minutes' WHERE scope_tag=$1",[scope]);
 const t=await state().issue("owner",owner);assert.ok(t?.token);
});
test("verified contact change is atomic, requires both proofs, preserves username and invalidates reset",async()=>{
 await resetBudgets();
 const current=await state().active("owner",owner);
 const reset=await state().issue("owner",owner);assert.ok(reset);
 await assert.rejects(state().issueContact("owner",owner,current,"student@example.test"));
 const proof=await state().issueContact("owner",owner,current,"new-owner@example.test");
 assert.equal(proof.oldEmail,owner.email);assert.equal(await state().contact("owner"),owner.email);
 assert.equal(await state().resolveEffective("owner",proof.newEmail),null);
 await assert.rejects(state().confirmContact("owner",owner,current,proof.oldToken,proof.oldToken,hash(7)));
 const out=await Promise.allSettled([state().confirmContact("owner",owner,current,proof.oldToken,proof.newToken,hash(7)),secondary().confirmContact("owner",owner,current,proof.oldToken,proof.newToken,hash(8))]);
 assert.equal(out.filter(x=>x.status==="fulfilled").length,1);
 assert.equal(await state().find(reset.token),null);
 assert.equal(await state().contact("owner"),proof.newEmail);
 assert.equal(await state().resolveEffective("owner",owner.email),null);
 assert.equal((await state().resolveEffective("owner",proof.newEmail)).key,"owner");
 assert.equal((await state().active("owner",owner)).email,proof.newEmail);
 assert.equal((await state().active("owner",owner)).username,owner.username);
 await resetBudgets();const next=await state().issue("owner",owner);assert.equal(next.email,proof.newEmail);
 assert.equal((await state().resolveEffective("student","student@example.test")).key,studentKey);
});

test("private profiles require optional migration and exact current account; atomic competing edits and phone removal",async()=>{
 const ownerCurrent=await state().active("owner",owner),studentCurrent=await secondary().active(studentKey,student);
 assert.equal(ownerCurrent.forcePasswordChange,false);assert.equal(studentCurrent.forcePasswordChange,false);
 await assert.rejects(state().readProfile("owner",owner,ownerCurrent),e=>e?.code==="42703");
 await installProfileFixture(pool);
 const initial=await state().readProfile("owner",owner,ownerCurrent),initialStudent=await secondary().readProfile(studentKey,student,studentCurrent);
 assert.deepEqual(initial,{enabled:true,username:owner.username,email:ownerCurrent.email,revision:0,name:"",phone:"",photo:null});
 assert.equal(initialStudent.name,"");assert.equal(initialStudent.phone,"");assert.equal(initialStudent.photo,null);
 await assert.rejects(state().writeProfile("owner",owner,studentCurrent,0,{name:"wrong",phone:"",photo:null}));
 await assert.rejects(state().writeProfile("owner",owner,owner,0,{name:"old credential",phone:"",photo:null}));
 const v={name:"Synthetic Teacher",phone:"+52 442 123 4567",photo:null};
 const out=await Promise.allSettled([state().writeProfile("owner",owner,ownerCurrent,0,v),secondary().writeProfile("owner",owner,ownerCurrent,0,{...v,name:"Other update"})]);
 assert.equal(out.filter(x=>x.status==="fulfilled").length,1);
 const saved=await secondary().readProfile("owner",owner,ownerCurrent);assert.equal(saved.revision,1);assert.equal(saved.phone,v.phone);assert.equal(saved.name,out.find(x=>x.status==="fulfilled").value.name);
 assert.deepEqual(await state().readProfile(studentKey,student,studentCurrent),initialStudent);
 const studentSaved=await state().writeProfile(studentKey,student,studentCurrent,0,{name:"Synthetic Learner",phone:"555 123 4567",photo:null});assert.equal(studentSaved.revision,1);
 const updated=await secondary().writeProfile(studentKey,student,studentCurrent,1,{name:studentSaved.name,phone:"",photo:null});assert.equal(updated.revision,2);assert.equal(updated.phone,"");
 await assert.rejects(state().writeProfile(studentKey,student,studentCurrent,1,{name:"Stale",phone:"",photo:null}),/actualizado/);
 assert.deepEqual(await state().active("owner",owner),ownerCurrent);assert.deepEqual(await state().active(studentKey,student),studentCurrent);
 const record=await pool.query("SELECT profile_data,profile_tag FROM abdf_auth_v2.credential WHERE scope_tag=$1 AND account_key='owner'",[scope]);assert.equal(record.rows[0].profile_data.phone,v.phone);assert.match(record.rows[0].profile_tag,/^[a-f0-9]{64}$/);
 await pool.query("UPDATE abdf_auth_v2.credential SET profile_data=jsonb_set(profile_data,'{name}','\"tampered\"'::jsonb) WHERE scope_tag=$1 AND account_key='owner'",[scope]);
 await assert.rejects(state().readProfile("owner",owner,ownerCurrent),/Profile binding mismatch/);
 await pool.query("UPDATE abdf_auth_v2.credential SET profile_data=$2::jsonb WHERE scope_tag=$1 AND account_key='owner'",[scope,JSON.stringify(record.rows[0].profile_data)]);
 assert.deepEqual(await secondary().readProfile("owner",owner,ownerCurrent),saved);
});

test("seed idempotence preserves current credentials; wrong installation or missing row fails closed",async()=>{
 const c=await state().active("owner",owner);await seedAuthState(pool,config,secret);assert.deepEqual(await state().active("owner",owner),c);
 const altered=parseAuthStateConfig(JSON.stringify({...config,origin:"https://wrong.example.test"}));
 await assert.rejects(seedAuthState(pool,altered,secret));
 await pool.query("DELETE FROM abdf_auth_v2.credential WHERE scope_tag=$1 AND account_key=$2",[scope,studentKey]);
 await assert.rejects(seedAuthState(pool,config,secret));await assert.rejects(state().active(studentKey,student));
});
test("runtime role cannot insert/delete credentials, change baseline, or alter schema",async()=>{
 await assert.rejects(runtime.query("DELETE FROM abdf_auth_v2.credential WHERE false"),/permission denied/i);
 await assert.rejects(runtime.query("UPDATE abdf_auth_v2.credential SET baseline_tag=baseline_tag WHERE false"),/permission denied/i);
 await assert.rejects(runtime.query("CREATE TABLE abdf_auth_v2.unauthorized(id int)"),/permission denied/i);
});
test("non-fixture databases and unverified production TLS are refused before connection",()=>{
 assert.throws(()=>createAuthPool("postgres://test:test@db.example.test/abdf",false));
 assert.throws(()=>createAuthPool("postgres://test:test@127.0.0.1/other",true));
});
