// Compiled production HTTP routes, entirely synthetic storage and mail; no external network.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createServer} from "node:net";
import {fileURLToPath} from "node:url";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {initializeFixture} from "./fixtures/auth-db-fixture.mjs";
const db=await initializeFixture();
const dir=await mkdtemp(join(tmpdir(),"abdf-email-recovery-fixture-")),mailbox=join(dir,"mail.jsonl");
const port=await new Promise((resolve,reject)=>{const s=createServer();s.once("error",reject);s.listen(0,"127.0.0.1",()=>{const p=s.address().port;s.close(()=>resolve(p));});});
const base="http://127.0.0.1:"+port,origin="https://abdf-recovery-fixture.test";
const next=fileURLToPath(new URL("../node_modules/next/dist/bin/next",import.meta.url)),preload=new URL("./fixtures/http-mock-drive.mjs",import.meta.url).href;
const ipHeader=process.env.ABDF_TEST_NETLIFY==="1"?"x-nf-client-connection-ip":"x-vercel-forwarded-for";
const server=spawn(process.execPath,["--import",preload,next,"start","--hostname","127.0.0.1","--port",String(port)],{stdio:["ignore","pipe","pipe"],env:{...process.env,NEXT_TELEMETRY_DISABLED:"1",ABDF_RECOVERY_TEST_MAILBOX:mailbox,ABDF_PROFILE_ENABLED:"1"}});
let logs="",checks=0;server.stdout.on("data",b=>logs+=b.toString());server.stderr.on("data",b=>logs+=b.toString());
const wait=ms=>new Promise(r=>setTimeout(r,ms)),check=s=>{checks++;console.log("PASS "+s)},jar=()=>new Map();
async function req(path,{cookies=jar(),method="GET",body,headers={}}={}){
 const h=new Headers({[ipHeader]:"192.0.2.10",...headers});if(cookies.size)h.set("Cookie",[...cookies].map(([k,v])=>k+"="+v).join("; "));
 if(body!==undefined){h.set("Content-Type","application/json");body=JSON.stringify(body);}
 const r=await fetch(base+path,{method,body,headers:h,redirect:"manual"});
 for(const sc of r.headers.getSetCookie()){const part=sc.split(";")[0],pos=part.indexOf("=");if(pos>0){const k=part.slice(0,pos),v=part.slice(pos+1);if(v)cookies.set(k,v);else cookies.delete(k);}}
 return r;
}
async function expect(path,options,status=200){const r=await req(path,options);assert.equal(r.status,status,path+" response "+r.status);return r.json();}
async function mails(){try{return (await readFile(mailbox,"utf8")).trim().split("\n").filter(Boolean).map(s=>JSON.parse(s));}catch(e){if(e.code==="ENOENT")return [];throw e;}}
async function mailAt(n,address){
 for(let i=0;i<100;i++){const m=await mails();if(m.length>=n){const mime=m[n-1].mime;assert.ok(mime.includes("To: "+address+"\r\n"));assert.ok(mime.includes("Content-Type: text/html; charset=UTF-8"));const part=mime.match(/Content-Type: text\/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n([\s\S]+?)\r\n--abdf-recovery-/)?.[1];assert.ok(part);const text=Buffer.from(part.replace(/\s/g,""),"base64").toString("utf8");const token=text.match(/\/restablecer\?lang=(?:es|en)&role=(?:owner|student)#([A-Za-z0-9_-]{43})/)?.[1];assert.ok(token);return token;}await wait(150);}
 throw Error("Synthetic mail not received");
}
const headers={Origin:origin,"Sec-Fetch-Site":"same-origin",[ipHeader]:"192.0.2.1"};
const requestPath="/api/auth/recovery/request",completePath="/api/auth/recovery/complete";
const issue=(role,identifier,h=headers)=>expect(requestPath,{method:"POST",headers:h,body:{role,identifier}},202);
const finish=(token,pw,cookies=jar())=>req(completePath,{method:"POST",headers,cookies,body:{token,newPassword:pw,confirmPassword:pw}});
try{
 let ready=false;for(let i=0;i<100;i++){if(server.exitCode!==null)throw Error("Server exited");try{if((await fetch(base)).ok){ready=true;break;}}catch{}await wait(250);}assert.ok(ready);
 assert.equal((await expect(requestPath,{})).enabled,true);
 for(const path of ["/recuperar?role=owner","/recuperar?role=student","/restablecer"]){assert.equal((await req(path)).status,200);}
 for(const path of ["/recuperar?role=owner","/restablecer"]){const r=await req(path);assert.match(r.headers.get("cache-control")||"",/no-store/);assert.equal(r.headers.get("referrer-policy"),"no-referrer");assert.match(r.headers.get("x-robots-tag")||"",/noindex/);}
 check("formal recovery routes and protected pages available on compiled app");
 const wrongType=await fetch(base+requestPath,{method:"POST",headers:{...headers,"Content-Type":"text/plain"},body:"{}"});assert.equal(wrongType.status,415);
 const large=await fetch(base+requestPath,{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({identifier:"x".repeat(2100)})});assert.equal(large.status,413);
 const largeComplete=await fetch(base+completePath,{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({token:"x".repeat(4200)})});assert.equal(largeComplete.status,413);
 check("public request bodies bounded and incompatible media rejected");
 const owner=jar(),student=jar();
 await expect("/api/auth/login",{method:"POST",cookies:owner,body:{username:"fixture-owner",password:"synthetic-owner-initial-42"}});
 await expect("/api/auth/change-password",{method:"POST",cookies:owner,body:{newPassword:"own8Test"}});
 await expect("/api/practice/auth",{method:"POST",cookies:student,body:{username:"fixture-student",password:"synthetic-student-initial-42"}});
 await expect("/api/practice/auth/change",{method:"POST",cookies:student,body:{newPassword:"stu8Test"}});
 assert.equal((await expect("/api/auth/me",{cookies:owner})).forcePasswordChange,false);
 assert.equal((await expect("/api/practice/auth",{cookies:student})).forcePasswordChange,false);
 check("normal first-access rotation uses shared atomic journal for both roles");

 const profilePath="/api/auth/profile",studentActor="student:"+(await expect("/api/practice/auth",{cookies:student})).studentId;
 const ownerProfileHeaders={...headers,"x-abdf-expected-actor":"owner"},studentProfileHeaders={...headers,"x-abdf-expected-actor":studentActor};
 const profileGet=(cookies,h)=>expect(profilePath,{cookies,headers:h});
 const profilePost=(cookies,h,body)=>req(profilePath,{cookies,headers:h,method:"POST",body});
 assert.equal((await req(profilePath)).status,401);
 assert.equal((await req(profilePath,{cookies:owner})).status,403);
 assert.equal((await req(profilePath,{cookies:student,headers:ownerProfileHeaders})).status,403);
 assert.equal((await req(profilePath,{cookies:new Map([...owner,...student]),headers:ownerProfileHeaders})).status,401);
 const emptyOwner=await profileGet(owner,ownerProfileHeaders),emptyStudent=await profileGet(student,studentProfileHeaders);
 assert.deepEqual(emptyOwner,{enabled:true,username:"fixture-owner",email:"owner@example.test",revision:0,name:"",phone:"",photo:null});
 assert.deepEqual(emptyStudent,{enabled:true,username:"fixture-student",email:"student@example.test",revision:0,name:"",phone:"",photo:null});
 const edit={revision:0,name:"Synthetic Teacher",phone:"+52 442 123 4567",photoAction:"keep",photo:null};
 assert.equal((await profilePost(owner,{...ownerProfileHeaders,Origin:"https://foreign.example.test"},edit)).status,403);
 assert.equal((await profilePost(owner,studentProfileHeaders,edit)).status,403);
 for(const bad of [{...edit,email:"other@example.test"},{...edit,phone:"not a number"},{...edit,photoAction:"replace",photo:"data:image/png;base64,AAAA"}])assert.equal((await profilePost(owner,ownerProfileHeaders,bad)).status,400);
 const ownerResult=await profilePost(owner,ownerProfileHeaders,edit);assert.equal(ownerResult.status,200);assert.match(ownerResult.headers.get("cache-control"),/private, no-store/);const ownerProfile=await ownerResult.json();
 assert.equal(ownerProfile.revision,1);assert.equal(ownerProfile.name,edit.name);assert.equal(ownerProfile.phone,edit.phone);assert.equal(ownerProfile.email,emptyOwner.email);
 assert.deepEqual(await profileGet(owner,ownerProfileHeaders),ownerProfile);assert.deepEqual(await profileGet(student,studentProfileHeaders),emptyStudent);
 const {default:sharp}=await import("sharp");
 const png=await sharp({create:{width:360,height:180,channels:3,background:"#142B45"}}).png().toBuffer();
 const profilePhotoEdit={revision:0,name:"Synthetic Learner",phone:"555 123 4567",photoAction:"replace",photo:"data:image/png;base64,"+png.toString("base64")};
 const studentResult=await profilePost(student,studentProfileHeaders,profilePhotoEdit);assert.equal(studentResult.status,200);const studentProfile=await studentResult.json();
 assert.equal(studentProfile.name,profilePhotoEdit.name);assert.equal(studentProfile.revision,1);assert.match(studentProfile.photo,/^data:image\/jpeg;base64,/);
 const meta=await sharp(Buffer.from(studentProfile.photo.split(",")[1],"base64")).metadata();assert.equal(meta.format,"jpeg");assert.equal(meta.width,256);assert.equal(meta.height,128);assert.equal(meta.exif,undefined);
 assert.deepEqual(await profileGet(student,studentProfileHeaders),studentProfile);assert.deepEqual(await profileGet(owner,ownerProfileHeaders),ownerProfile);
 assert.equal((await profilePost(student,studentProfileHeaders,profilePhotoEdit)).status,409);
 const competing=[{revision:1,name:studentProfile.name,phone:"555 000 0001",photoAction:"keep",photo:null},{revision:1,name:studentProfile.name,phone:"555 000 0002",photoAction:"keep",photo:null}];
 const race=await Promise.all(competing.map(x=>profilePost(student,studentProfileHeaders,x)));assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);const afterRace=await profileGet(student,studentProfileHeaders);assert.equal(afterRace.revision,2);assert.equal(afterRace.photo,studentProfile.photo);
 const clear=await profilePost(student,studentProfileHeaders,{revision:2,name:studentProfile.name,phone:"",photoAction:"remove",photo:null});assert.equal(clear.status,200);const savedStudentProfile=await clear.json();assert.equal(savedStudentProfile.revision,3);assert.equal(savedStudentProfile.phone,"");assert.equal(savedStudentProfile.photo,null);assert.equal(savedStudentProfile.email,emptyStudent.email);
 assert.equal((await mails()).length,0);assert.equal((await expect("/api/auth/me",{cookies:owner})).username,ownerProfile.username);
 check("private profile HTTP: exact actor, verified contact separate, bounded photo decode, atomic versions, optional phone and photo removal, no mail or other account mutation");

 assert.equal((await req(requestPath,{method:"POST",headers:{...headers,Origin:"https://foreign.example.test"},body:{role:"owner",identifier:"fixture-owner"}})).status,403);
 const unknown=await issue("student","unknown@example.test",{...headers,[ipHeader]:"192.0.2.2"});
 const valid=await issue("owner","fixture-owner");assert.deepEqual(valid,unknown);
 const t=await mailAt(1,"owner@example.test");assert.equal((await mails()).length,1);
 check("same public response for unknown and known; verified destination only; foreign origin rejected");
 assert.equal((await finish(t,"short07")).status,400);
 assert.equal((await finish(t,"password")).status,422);
 const a=jar(),b=jar(),out=await Promise.all([finish(t,"new8Own1",a),finish(t,"new8Own2",b)]);
 assert.equal(out.filter(r=>r.status===200).length,1);
 const password=out[0].status===200?"new8Own1":"new8Own2";
 assert.equal(a.size,0);assert.equal(b.size,0);
 assert.equal((await req("/api/auth/me",{cookies:owner})).status,401);
 assert.equal((await req("/api/auth/login",{method:"POST",body:{username:"fixture-owner",password:"own8Test"}})).status,401);
 const fresh=jar();await expect("/api/auth/login",{method:"POST",cookies:fresh,body:{username:"fixture-owner",password}});
 assert.equal((await expect("/api/auth/me",{cookies:fresh})).forcePasswordChange,false);
 assert.equal((await finish(t,"new8Own3")).status,403);
 assert.equal((await expect("/api/practice/auth",{cookies:student})).role,"student");
 check("owner recovery: concurrent token single-use, 7 rejected, 8 accepted, previous sessions and password invalid, student untouched");
 await issue("student","student@example.test",{...headers,[ipHeader]:"192.0.2.3"});const st=await mailAt(2,"student@example.test");
 assert.equal((await finish(st,"new8Stu1")).status,200);
 assert.equal((await req("/api/practice/auth",{cookies:student})).status,401);
 assert.equal((await req("/api/practice/auth",{method:"POST",body:{username:"fixture-student",password:"stu8Test"}})).status,401);
 const newStudent=jar();await expect("/api/practice/auth",{method:"POST",cookies:newStudent,body:{username:"fixture-student",password:"new8Stu1"}});
 assert.equal((await req(profilePath,{cookies:student,headers:studentProfileHeaders})).status,401);assert.deepEqual(await profileGet(newStudent,studentProfileHeaders),savedStudentProfile);
 assert.equal((await expect("/api/practice/auth",{cookies:newStudent})).role,"student");
 assert.equal((await expect("/api/auth/me",{cookies:fresh})).role,"owner");
 check("student recovery: verified mailbox, new login, role separation and old sessions revoked");
 const contactPath="/api/auth/contact",contactHeaders={...headers,[ipHeader]:"192.0.2.40"};
 assert.equal((await req(contactPath)).status,401);
 assert.deepEqual(await expect(contactPath,{cookies:newStudent}),{enabled:true,email:"student@example.test"});
 const cReq={action:"request",newEmail:"student-updated@example.test",password:"new8Stu1",confirm:true};
 assert.equal((await req(contactPath,{method:"POST",headers:{...contactHeaders,Origin:"https://foreign.example.test"},cookies:newStudent,body:cReq})).status,403);
 assert.equal((await req(contactPath,{method:"POST",headers:contactHeaders,cookies:newStudent,body:{...cReq,password:"incorrect"}})).status,403);
 await db.query("DELETE FROM abdf_auth_v2.budget");
 assert.equal((await expect(contactPath,{method:"POST",headers:contactHeaders,cookies:newStudent,body:cReq})).status,"proofs-requested");
 const contactMail=async(n,address)=>{for(let i=0;i<100;i++){const m=await mails();if(m.length>=n){const mime=m[n-1].mime;assert.ok(mime.includes("To: "+address+"\r\n"));const part=mime.match(/Content-Type: text\/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n([\s\S]+?)\r\n--abdf-contact-/)?.[1];assert.ok(part);const text=Buffer.from(part.replace(/\s/g,""),"base64").toString("utf8");const token=text.match(/(?:^|\r?\n)([A-Za-z0-9_-]{43})(?:\r?\n|$)/)?.[1];assert.ok(token);return token;}await wait(150);}throw Error("Synthetic contact proof absent");};
 const oldCode=await contactMail(3,"student@example.test"),newCode=await contactMail(4,"student-updated@example.test");
 assert.equal((await expect(contactPath,{cookies:newStudent})).email,"student@example.test");
 const cConfirm={action:"confirm",password:"new8Stu1",oldCode,newCode,confirm:true};
 assert.equal((await req(contactPath,{method:"POST",headers:contactHeaders,cookies:newStudent,body:{...cConfirm,newCode:oldCode}})).status,403);
 const prior=new Map(newStudent);assert.equal((await expect(contactPath,{method:"POST",headers:contactHeaders,cookies:newStudent,body:cConfirm})).status,"changed");
 assert.equal((await req("/api/practice/auth",{cookies:prior})).status,401);assert.equal(newStudent.size,0);
 const newAlias=jar();await expect("/api/practice/auth",{method:"POST",cookies:newAlias,body:{username:"student-updated@example.test",password:"new8Stu1"}});
 assert.equal((await expect(contactPath,{cookies:newAlias})).email,"student-updated@example.test");
 assert.deepEqual(await profileGet(newAlias,studentProfileHeaders),{...savedStudentProfile,email:"student-updated@example.test"});assert.deepEqual(await profileGet(fresh,ownerProfileHeaders),ownerProfile);
 check("profile persists through credential recovery and verified contact change, stable account identity");
 assert.equal((await req("/api/practice/auth",{method:"POST",body:{username:"student@example.test",password:"new8Stu1"}})).status,401);
 assert.equal((await expect("/api/auth/me",{cookies:fresh})).role,"owner");
 check("authenticated contact change: two independent mailbox proofs, single use, old sessions and old alias revoked, new alias works, other role untouched");
 console.log(JSON.stringify({status:"PASS_EMAIL_RECOVERY_HTTP_SYNTHETIC",checks,scope:"compiled application with isolated Drive and Gmail fixtures; no real delivery or production"}));
}catch(e){console.error(String(e));console.error(logs.slice(-6000));process.exitCode=1;}
finally{server.kill();await new Promise(resolve=>{if(server.exitCode!==null)resolve();else server.once("exit",resolve)});await rm(dir,{recursive:true,force:true});await db.end();}
