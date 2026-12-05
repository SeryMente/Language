import {readPilotCredential,privateRoot} from "../src/lib/pilot-drive.ts";
import {credentialTag,normalized,validEmail} from "../src/lib/email-recovery-core.ts";
import {parseAuthStateConfig,seedAuthState} from "../src/lib/auth-state.ts";
import {createAuthPool} from "../src/lib/auth-db.ts";
import {readFile,writeFile} from "node:fs/promises";
import {isAbsolute} from "node:path";
const fail=()=>{throw Error("Recovery bootstrap precondition not met");};
let pool;
try{
 if(process.env.VERCEL!=="1"||process.env.ABDF_RECOVERY_BOOTSTRAP_ONESHOT!=="20261205-abdf-auth-v2"||process.env.ABDF_EMAIL_RECOVERY_CONFIG_JSON||process.env.ABDF_AUTH_STATE_CONFIG_JSON||process.env.ABDF_RECOVERY_MAIL_ENABLED==="1")fail();
 const output=process.env.ABDF_AUTH_PREPARE_CONFIG_FILE,admin=process.env.ABDF_AUTH_ADMIN_DATABASE_URL;
 if(!output||!isAbsolute(output)||!admin)fail();
 await privateRoot();
 const studentId=process.env.ABDF_STUDENT_ID||"",secret=process.env.APP_SESSION_SECRET||"";
 if(!/^[a-f0-9-]{36}$/i.test(studentId)||secret.length<32)fail();
 const bindings=JSON.parse(process.env.ABDF_RECOVERY_BOOTSTRAP_BINDINGS_JSON||"null");
 if(!Array.isArray(bindings)||bindings.length!==2||new Set(bindings.map(b=>b.key)).size!==2||!bindings.some(b=>b.key==="owner")||!bindings.some(b=>b.key==="student-"+studentId))fail();
 const accounts=[];
 for(const b of bindings){
  if(!b||Object.keys(b).sort().join(",")!=="email,key,username"||typeof b.username!=="string"||normalized(b.username)!==b.username||!validEmail(b.email)||normalized(b.email)!==b.email)fail();
  const owner=b.key==="owner";
  const stored=await readPilotCredential(owner?"owner":"student");
  const base=stored??(owner?{username:normalized(process.env.AUTH_USERNAME||""),email:normalized(process.env.AUTH_EMAIL||""),passwordHash:process.env.AUTH_PASSWORD_HASH||"",forcePasswordChange:process.env.AUTH_FORCE_PASSWORD_CHANGE!=="0"}:{role:"student",studentId,username:normalized(process.env.ABDF_STUDENT_USERNAME||""),passwordHash:process.env.ABDF_STUDENT_PASSWORD_HASH||"",forcePasswordChange:process.env.ABDF_STUDENT_FORCE_PASSWORD_CHANGE!=="0"});
  if(normalized(base.username)!==b.username||(owner&&base.email&&normalized(base.email)!==b.email)||(!owner&&(base.role!=="student"||base.studentId!==studentId)))fail();
  accounts.push({...b,baselineTag:credentialTag(b.key,base,secret)});
 }
 const config=parseAuthStateConfig(JSON.stringify({version:2,origin:"https://learning-lab-taupe.vercel.app",accounts}));
 // The DBA applies the schema and dedicated role grants separately. No automatic DDL.
 pool=createAuthPool(admin,false);
 await seedAuthState(pool,config,secret);
 await writeFile(output,JSON.stringify(config),{flag:"wx",mode:0o600});
 const read=JSON.parse(await readFile(output,"utf8"));if(JSON.stringify(read)!==JSON.stringify(config))fail();
 console.log(JSON.stringify({status:"PASS_AUTH_STATE_SEEDED_AND_PRIVATE_CONFIG_WRITTEN",accounts:2,credentialsChanged:false,mailSent:false,activated:false}));
}catch{console.error("AUTH_STATE_BOOTSTRAP_DENIED_OR_UNVERIFIED");process.exitCode=1;}
finally{await pool?.end();}
