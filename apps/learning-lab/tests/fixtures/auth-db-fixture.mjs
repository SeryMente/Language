import {readFile} from "node:fs/promises";
import {scryptSync} from "node:crypto";
import {createAuthPool} from "../../src/lib/auth-db.ts";
import {parseAuthStateConfig,seedAuthState,authStateScope} from "../../src/lib/auth-state.ts";
import {credentialTag} from "../../src/lib/email-recovery-core.ts";
import {studentId} from "./mock-drive.mjs";
export const secret="fixture-only-not-a-real-secret-01234567890123456789";
const hash=(password,salt)=>"scrypt$"+salt+"$"+scryptSync(password,salt,64).toString("hex");
export const owner={username:"fixture-owner",email:"owner@example.test",passwordHash:hash("synthetic-owner-initial-42","1".repeat(32)),forcePasswordChange:true};
export const student={username:"fixture-student",role:"student",studentId,passwordHash:hash("synthetic-student-initial-42","2".repeat(32)),forcePasswordChange:true};
export const studentKey="student-"+studentId;
export const config=parseAuthStateConfig(JSON.stringify({version:2,origin:"https://abdf-recovery-fixture.test",accounts:[{key:"owner",username:owner.username,email:owner.email,baselineTag:credentialTag("owner",owner,secret)},{key:studentKey,username:student.username,email:"student@example.test",baselineTag:credentialTag(studentKey,student,secret)}]}));
export const scope=authStateScope(config,secret);
export const testURL=process.env.ABDF_AUTH_TEST_DATABASE_URL;
function runtimeURL(){
 if(!testURL)throw Error("Isolated database required");
 const u=new URL(testURL);u.username="abdf_fixture_runtime";u.password="synthetic_runtime_only";return u.toString();
}
export function fixtureRuntimePool(){return createAuthPool(runtimeURL(),true);}
export async function installContactFixture(pool){
 await pool.query(await readFile(new URL("../../db/auth-contact-v1.sql",import.meta.url),"utf8"));
 const grants=await readFile(new URL("../../db/auth-contact-runtime-grants.sql",import.meta.url),"utf8");
 await pool.query(grants.replaceAll(':"runtime_role"','abdf_fixture_runtime'));
}

export async function installProfileFixture(pool){
 await pool.query(await readFile(new URL("../../db/auth-profile-v1.sql",import.meta.url),"utf8"));
 const grants=await readFile(new URL("../../db/auth-profile-runtime-grants.sql",import.meta.url),"utf8");
 await pool.query(grants.replaceAll(':"runtime_role"','abdf_fixture_runtime'));
}

export async function initializeFixture({includeContact=true,includeProfile=includeContact}={}){
 if(!testURL)throw Error("Isolated PostgreSQL test URL required");
 const pool=createAuthPool(testURL,true);
 try{
  // Only the named loopback fixture can be reset. No production connection is accepted.
  await pool.query("DROP SCHEMA IF EXISTS abdf_auth_v2 CASCADE");
  await pool.query(await readFile(new URL("../../db/auth-state-v2.sql",import.meta.url),"utf8"));
  await seedAuthState(pool,config,secret);
  await pool.query("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='abdf_fixture_runtime') THEN CREATE ROLE abdf_fixture_runtime LOGIN PASSWORD 'synthetic_runtime_only'; END IF; END $$");
  const grants=await readFile(new URL("../../db/auth-state-runtime-grants.sql",import.meta.url),"utf8");
  await pool.query(grants.replaceAll(':"runtime_role"','abdf_fixture_runtime'));
  if(includeContact)await installContactFixture(pool);
  if(includeProfile)await installProfileFixture(pool);
  return pool;
 }catch(e){await pool.end();throw e;}
}
export const runtimeFixtureEnv=()=>({ABDF_AUTH_DATABASE_URL:runtimeURL(),ABDF_AUTH_TEST_DATABASE:"1",ABDF_AUTH_STATE_CONFIG_JSON:JSON.stringify(config)});
