import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createServer} from "node:net";
import {fileURLToPath} from "node:url";
const port=await new Promise((resolve,reject)=>{const s=createServer();s.once("error",reject);s.listen(0,"127.0.0.1",()=>{const p=s.address().port;s.close(()=>resolve(p));});});
const base="http://127.0.0.1:"+port,preload=new URL("./fixtures/http-mock-drive.mjs",import.meta.url).href,next=fileURLToPath(new URL("../node_modules/next/dist/bin/next",import.meta.url));
const server=spawn(process.execPath,["--import",preload,next,"start","--hostname","127.0.0.1","--port",String(port)],{stdio:"ignore",env:{...process.env,NEXT_TELEMETRY_DISABLED:"1",ABDF_TEST_RECOVERY_FIXTURE:"1"},windowsHide:true});
const code=Buffer.alloc(32,77).toString("base64url"),old="synthetic-owner-initial-42",a="synthetic-owner-recovered-A42",b="synthetic-owner-recovered-B42",studentPw="synthetic-student-rotated-42";
const jar=()=>new Map();
async function req(path,{cookies=jar(),method="GET",body,origin=base}={}){
 const h=new Headers();if(origin)h.set("Origin",origin);if(cookies.size)h.set("Cookie",[...cookies].map(([k,v])=>k+"="+v).join("; "));
 if(body!==undefined){h.set("Content-Type","application/json");body=JSON.stringify(body);}
 const r=await fetch(base+path,{method,headers:h,body,redirect:"manual"});
 for(const sc of r.headers.getSetCookie()){const s=sc.split(";")[0],i=s.indexOf("=");if(i>0){if(s.slice(i+1))cookies.set(s.slice(0,i),s.slice(i+1));else cookies.delete(s.slice(0,i));}}
 return r;
}
const ok=async(path,o,status=200)=>{const r=await req(path,o);assert.equal(r.status,status,path+" "+r.status);return r.json();};
try{
 let ready=false;for(let i=0;i<120;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,250));}assert(ready);
 const student=jar(),owner=jar();
 await ok("/api/practice/auth",{method:"POST",cookies:student,body:{username:"fixture-student",password:"synthetic-student-initial-42"}});assert.equal((await ok("/api/practice/auth",{cookies:student})).forcePasswordChange,true);
 await ok("/api/practice/auth/change",{method:"POST",cookies:student,body:{newPassword:studentPw}});assert.equal((await ok("/api/practice/auth",{cookies:student})).forcePasswordChange,false);
 await ok("/api/auth/login",{method:"POST",cookies:owner,body:{username:"fixture-owner",password:old}});const stale=new Map(owner);
 const path="/api/auth/recover",body={code,newPassword:a};
 await ok(path,{method:"POST",body,origin:"https://outside.invalid"},403);await ok(path,{method:"POST",body,origin:null},403);
 await ok(path,{method:"POST",body:{...body,code:Buffer.alloc(32,78).toString("base64url")}},403);
 await ok(path,{method:"POST",body:{...body,newPassword:"short"}},400);
 await ok(path,{method:"POST",body:{...body,newPassword:old}},403);
 await ok(path,{method:"POST",body:{...body,role:"student"}},400);
 const x=jar(),y=jar(),results=await Promise.all([req(path,{method:"POST",cookies:x,body}),req(path,{method:"POST",cookies:y,body:{code,newPassword:b}})]);
 const statuses=results.map(r=>r.status);assert.equal(statuses.filter(s=>s===200).length,1);assert.ok(statuses.filter(s=>s!==200).every(s=>s===403));
 const newPw=statuses[0]===200?a:b;assert.equal(x.size+y.size,0);
 await ok(path,{method:"POST",body},403);
 await ok("/api/auth/me",{cookies:stale},401);
 await ok("/api/auth/login",{method:"POST",body:{username:"fixture-owner",password:old}},401);
 const fresh=jar();await ok("/api/auth/login",{method:"POST",cookies:fresh,body:{username:"fixture-owner",password:newPw}});
 assert.equal((await ok("/api/auth/me",{cookies:fresh})).forcePasswordChange,false);
 assert.equal((await ok("/api/practice/auth",{cookies:student})).forcePasswordChange,false);
 const s2=jar();await ok("/api/practice/auth",{method:"POST",cookies:s2,body:{username:"fixture-student",password:studentPw}});assert.equal((await ok("/api/practice/auth",{cookies:s2})).role,"student");
 await ok("/api/auth/change-password",{method:"POST",cookies:fresh,body:{newPassword:"synthetic-owner-after-recovery-42"}});
 await ok(path,{method:"POST",body},403);
 console.log("PASS owner recovery: origin, code, single-use concurrent claim, old sessions/password invalidated, student unchanged, future normal rotation");
}finally{server.kill();}
