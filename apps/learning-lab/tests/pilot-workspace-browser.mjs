// Isolated, real Chromium UI acceptance. Uses only a temporary profile and synthetic provider.
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createServer} from "node:net";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {wav,sha} from "./fixtures/mock-drive.mjs";
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const until=async(fn,label)=>{for(let i=0;i<100;i++){try{const v=await fn();if(v)return v;}catch{}await wait(150);}throw Error("Timeout: "+label);};
const port=await new Promise((resolve,reject)=>{const s=createServer();s.once("error",reject);s.listen(0,"127.0.0.1",()=>{const p=s.address().port;s.close(()=>resolve(p));});});
const base="http://127.0.0.1:"+port;
const profile=await mkdtemp(join(tmpdir(),"abdf-workspace-fixture-"));
const next=fileURLToPath(new URL("../node_modules/next/dist/bin/next",import.meta.url));
const preload=new URL("./fixtures/http-mock-drive.mjs",import.meta.url).href;
const server=spawn(process.execPath,["--import",preload,next,"start","--hostname","127.0.0.1","--port",String(port)],{stdio:"ignore",env:{...process.env,NEXT_TELEMETRY_DISABLED:"1"},windowsHide:true});
let browser,ws,seq=0;
const pending=new Map();
async function call(method,params={},sessionId){
 if(ws.readyState!==WebSocket.OPEN)throw Error("Browser connection closed.");
 const id=++seq;
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{pending.delete(id);reject(Error("Browser command timeout: "+method));},12000);
  pending.set(id,{resolve:v=>{clearTimeout(timer);resolve(v);},reject:e=>{clearTimeout(timer);reject(e);}});
  ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));
 });
}
async function evaluate(expression){
 const res=await call("Runtime.evaluate",{expression,awaitPromise:true,returnByValue:true,userGesture:true});
 if(res.exceptionDetails)throw Error("Browser evaluation failed.");
 return res.result.value;
}
async function corruptExchangeReceipt(kind,field,value){
 return evaluate("(()=>{const prior=window.fetch;window.fetch=async function(input,init){const r=await prior.call(this,input,init);if(new URL(typeof input==='string'?input:input.url,location.href).pathname==='/api/practice/exchange'&&init?.method==='POST'&&r.ok){const d=await r.clone().json();if(d.item?.kind==="+JSON.stringify(kind)+"){window.fetch=prior;const keys="+JSON.stringify(field.split("."))+";let target=d.item;for(const k of keys.slice(0,-1))target=target[k];target[keys.at(-1)]="+JSON.stringify(value)+";return new Response(JSON.stringify(d),{status:r.status,headers:{'Content-Type':'application/json'}});}}return r;};return true;})()");
}
// Inspect the actual accessibility tree, not just the HTML attribute.
async function accessibleName(selector,expected){
 const root=await call("DOM.getDocument");
 const {nodeId}=await call("DOM.querySelector",{nodeId:root.root.nodeId,selector});
 assert.ok(nodeId,"Missing accessible element "+selector);
 const {nodes}=await call("Accessibility.getPartialAXTree",{nodeId,fetchRelatives:false});
 const normalize=s=>String(s??"").trim().replace(/\s+/g," ");
 assert.ok(nodes.some(n=>!n.ignored&&normalize(n.name?.value)===expected),"Accessible name missing: "+expected+"; AX="+JSON.stringify(nodes.map(n=>({role:n.role?.value,name:n.name?.value,ignored:n.ignored}))));
}
async function navigate(url){await call("Page.navigate",{url});await until(async()=>await evaluate("document.readyState === 'complete'"),"page load");}
async function click(text){
 await until(async()=>await evaluate("Array.from(document.querySelectorAll('button')).some(b=>!b.disabled&&b.textContent.trim()==="+JSON.stringify(text)+")"),"enabled "+text);
 assert.ok(await evaluate("(()=>{const b=Array.from(document.querySelectorAll('button')).find(b=>!b.disabled&&b.textContent.trim()==="+JSON.stringify(text)+");if(!b)return false;b.click();return true;})()"));
}
try{
 await until(async()=>(await fetch(base)).ok,"synthetic Next server");
 const executable=process.env.ABDF_TEST_CHROME||(process.platform==="win32"?"C:/Program Files/Google/Chrome/Application/chrome.exe":"google-chrome");
 const args=["--headless=new","--no-first-run","--no-default-browser-check","--disable-background-networking","--disable-sync","--disable-extensions","--disable-component-update","--disable-dev-shm-usage","--mute-audio","--remote-debugging-port=0","--remote-debugging-address=127.0.0.1","--user-data-dir="+profile,"about:blank"];
 if(process.getuid?.()===0)args.unshift("--no-sandbox");
 browser=spawn(executable,args,{stdio:"ignore",windowsHide:true});browser.on("error",()=>{});
 const devtools=await until(async()=>(await readFile(join(profile,"DevToolsActivePort"),"utf8")).split(/\r?\n/)[0],"isolated Chromium");
 const pages=await (await fetch("http://127.0.0.1:"+devtools+"/json/list")).json();
 const page=pages.find(p=>p.type==="page");assert.ok(page);
 ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener("open",resolve,{once:true});ws.addEventListener("error",reject,{once:true});});
 ws.addEventListener("message",e=>{const v=JSON.parse(e.data);if(!v.id)return;const p=pending.get(v.id);if(p){pending.delete(v.id);v.error?p.reject(Error(v.error.message)):p.resolve(v.result);}});
 await call("Page.enable");await call("Runtime.enable");await call("Network.enable");

 // Compiled local fixture routes only; no real learner, microphone or remote provider.
 const viewport=async(width,height)=>{await call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:false});await wait(150);};
 const fit=async label=>{const box=await evaluate("({client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth})");assert.ok(box.scroll<=box.client+1,label+" horizontal overflow: "+JSON.stringify(box));};
 const authAs=async(role)=>evaluate("(async()=>{const student="+JSON.stringify(role==="student")+";const h={'Content-Type':'application/json'};const a=await fetch(student?'/api/practice/auth':'/api/auth/login',{method:'POST',headers:h,body:JSON.stringify({username:student?'fixture-student':'fixture-owner',password:student?'synthetic-student-initial-42':'synthetic-owner-initial-42'})});if(!a.ok)return a.status;return (await fetch(student?'/api/practice/auth/change':'/api/auth/change-password',{method:'POST',headers:h,body:JSON.stringify({newPassword:student?'synthetic-student-rotated-42':'synthetic-owner-rotated-42'})})).status;})()");
 if(process.env.ABDF_TEST_TRANSCRIPT_SYNC==="1"||process.env.ABDF_TEST_TRANSCRIPT_REVIEW==="1"){
  // The sound is a generated tone, not a recording of a person. Synthetic timestamp
  // results test the actual playback/seek UI only, not ASR or learner performance.
  await viewport(1440,900);await navigate(base+"/practica");
  await until(async()=>await evaluate("Boolean(document.querySelector('#username'))"),"sync student sign-in");
  assert.equal(await authAs("student"),200);
  const bytes=wav(32000),encoded=bytes.toString("base64"),digest=sha(bytes);
  const sample=await evaluate("(async()=>{const bytes=Uint8Array.from(atob("+JSON.stringify(encoded)+"),c=>c.charCodeAt(0));const j=async(p,body)=>{const r=await fetch(p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw Error(p+' '+r.status);return r.json()};const start=await j('/api/practice/samples',{draftId:crypto.randomUUID(),mimeType:'audio/wav',sizeBytes:bytes.length,sha256:"+JSON.stringify(digest)+",noticeVersion:'abdf-pilot-audio-v1',recording:true,storage:true});const r=await fetch('/api/practice/upload',{method:'POST',headers:{'x-abdf-upload':start.token,'x-abdf-offset':'0','Content-Type':'application/octet-stream'},body:bytes});if(!r.ok)throw Error('audio '+r.status);const d=await r.json();return d.sample})()");
  assert.equal(sample.sha256,digest);
  const feedbackStudentHeader=(await call("Network.getCookies",{urls:[base]})).cookies.map(c=>c.name+"="+c.value).join("; ");assert.ok(feedbackStudentHeader);
  await call("Network.clearBrowserCookies");await navigate(base+"/expediente");assert.equal(await authAs("owner"),200);
  await evaluate("(async()=>{const post=async(p,body)=>{const r=await fetch(p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw Error(p+' '+r.status+' '+(await r.text()).slice(0,200));return r.json()};const p=await post('/api/goals',{kind:'proposal',requestId:crypto.randomUUID(),baseId:null,derivedFrom:null,confirm:true,content:{targetLanguage:'Spanish',supportLanguage:'English',objectives:[{original:'Synthetic objective',task:'Synthetic task',behavior:'Synthetic observed action',context:'Synthetic independent context',evidence:'Synthetic reviewed audio',comparison:'Same task',criterion:'Synthetic criterion'}]}});await post('/api/goals',{kind:'publication',requestId:crypto.randomUUID(),proposalId:p.event.id,baseId:null,agreementId:null,agreementReference:'Synthetic offline agreement',confirm:true});return true})()");
  await navigate(base+"/expediente");
  const feedbackForm="document.querySelector('#exchange-observation').form";
  const feedbackShare=feedbackForm+".elements.namedItem('exchangeShare')";
  const editFeedback=async(id,value)=>evaluate("(()=>{const x=document.getElementById("+JSON.stringify(id)+");Object.getOwnPropertyDescriptor(Object.getPrototypeOf(x),'value').set.call(x,"+JSON.stringify(value)+");x.dispatchEvent(new Event(x instanceof HTMLSelectElement?'change':'input',{bubbles:true}));return true;})()");
  await until(async()=>await evaluate("Boolean(document.querySelector('#exchange-sample')&&!document.querySelector('#exchange-sample').disabled&&Array.from(document.querySelector('#exchange-sample').options).some(o=>o.value==="+JSON.stringify(sample.id)+"))"),"teacher feedback on assigned synthetic original");
  await editFeedback("exchange-sample",sample.id);await editFeedback("exchange-observation","Synthetic teacher observation");await editFeedback("exchange-next","Synthetic preliminary next step");
  await evaluate(feedbackShare+".click()");
  assert.equal(await evaluate(feedbackShare+".checked"),true);
  await editFeedback("exchange-next","Synthetic revised next step");
  assert.equal(await evaluate(feedbackShare+".checked"),false);
  await evaluate(feedbackShare+".click()");
  await editFeedback("exchange-sample","");
  assert.equal(await evaluate(feedbackShare+".checked"),false);
  await editFeedback("exchange-sample",sample.id);
  await evaluate(feedbackShare+".click()");
  await click("Publicar devolución");
  await until(async()=>await evaluate("document.body.innerText.includes('Devolución publicada y recuperada.')"),"teacher feedback receipt");
  const sharedFeedback=await evaluate("(async()=>{const d=await(await fetch('/api/practice/exchange')).json();return d.items.filter(x=>x.kind==='feedback')})()");
  assert.equal(sharedFeedback.length,1);assert.equal(sharedFeedback[0].sampleId,sample.id);assert.equal(sharedFeedback[0].nextStep,"Synthetic revised next step");
  const feedbackStudent=await fetch(base+"/api/practice/exchange",{headers:{Cookie:feedbackStudentHeader}});assert.equal(feedbackStudent.status,200);
  assert.deepEqual((await feedbackStudent.json()).items.filter(x=>x.kind==="feedback"),sharedFeedback);
  console.log("PASS_BROWSER_FEEDBACK_SHARE_SCOPE: changed feedback or selected original invalidates publication consent, exact revised feedback read by both assigned roles; synthetic only.");

  await until(async()=>await evaluate("Array.from(document.querySelectorAll('summary')).some(s=>s.textContent.trim()==='Acreditar prácticas autónomas')"),"practice provenance panel");
  await evaluate("Array.from(document.querySelectorAll('summary')).find(s=>s.textContent.trim()==='Acreditar prácticas autónomas').click()");
  const provenance="document.querySelector('[name=reviewedSession]').form";
  const provenanceField=async(name,value)=>evaluate("(()=>{const el="+provenance+".elements.namedItem("+JSON.stringify(name)+");Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,"+JSON.stringify(value)+");el.dispatchEvent(new Event(el instanceof HTMLTextAreaElement?'input':'change',{bubbles:true}));return true;})()");
  await until(async()=>await evaluate("Boolean(document.querySelector('[name=reviewedSession]'))"),"practice provenance form");
  await provenanceField("sampleId",sample.id);
  await provenanceField("recordedDate","2026-12-05");
  await provenanceField("sessionReason","Synthetic preliminary reason");
  const reviewedSession=provenance+".elements.namedItem('reviewedSession')";
  await evaluate(reviewedSession+".click()");
  assert.equal(await evaluate(reviewedSession+".checked"),true);
  await provenanceField("recordedDate","2026-12-06");
  assert.equal(await evaluate(reviewedSession+".checked"),false);
  await evaluate(reviewedSession+".click()");
  await provenanceField("sessionReason","Synthetic recorded date");
  assert.equal(await evaluate(reviewedSession+".checked"),false);
  await evaluate(reviewedSession+".click()");
  await provenanceField("sampleId","");
  assert.equal(await evaluate(reviewedSession+".checked"),false);
  await provenanceField("sampleId",sample.id);
  assert.equal(await evaluate(reviewedSession+".checked"),false);
  await evaluate(reviewedSession+".click()");
  await click("Acreditar original de práctica");
  await until(async()=>await evaluate("document.body.innerText.includes('Registro privado recuperado.')"),"practice provenance saved");
  const setup=await evaluate("(async()=>{const ds=(await(await fetch('/api/d02')).json()).state;const source=ds.sources.find(s=>s.id==="+JSON.stringify(sample.id)+");if(!source)throw Error('Practice source missing');const r=await fetch('/api/d02/language',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'language-request',operation:'transcribe',requestId:crypto.randomUUID(),expectedHead:ds.head,goalId:ds.goal.id,confirm:true,sourceId:source.id,reviewId:null,rubricId:null,authorizationReference:'Synthetic fixture consent',externalProcessing:true,supersedes:null,retryConfirmed:false})});if(!r.ok)throw Error('fixture transcription '+r.status);const tx=await r.json();return {source,segments:tx.event.payload.segments}})()");
  assert.equal(setup.source.sha256,digest);
  console.log("PASS_BROWSER_PRACTICE_PROVENANCE: date, reason and source edits invalidate prior attestation; explicit reapproval and verified original persisted; synthetic only.");
  assert.equal(setup.source.durationMs,2000);assert.equal(setup.segments.length,process.env.ABDF_TEST_TRANSCRIPT_REVIEW==="1"?65:4);assert.ok(setup.segments.every(s=>s.speaker==="unknown"));
  await navigate(base+"/expediente");
  await until(async()=>await evaluate("Array.from(document.querySelectorAll('summary')).some(s=>s.textContent.trim()==='Transcripción y análisis lingüístico')"),"language panel");
  await evaluate("Array.from(document.querySelectorAll('summary')).find(s=>s.textContent.trim()==='Transcripción y análisis lingüístico').click()");
  await evaluate("(()=>{const panel=Array.from(document.querySelectorAll('details')).find(d=>d.querySelector('summary')?.textContent.trim()==='Transcripción y análisis lingüístico');const s=panel.querySelector('select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,"+JSON.stringify(sample.id)+");s.dispatchEvent(new Event('change',{bubbles:true}));})()");
  const audioExpr="document.querySelector('audio[aria-label=\"Escuchar original seleccionado\"]')";
  await until(async()=>await evaluate("Boolean("+audioExpr+"&&"+audioExpr+".readyState>=1)"),"real WAV metadata");
  assert.equal(await evaluate(audioExpr+".duration"),2);
  if(process.env.ABDF_TEST_TRANSCRIPT_REVIEW==="1"){
   const selectPage=async(page)=>evaluate("(()=>{const s=document.querySelector('select[aria-label=\"Página de transcripción\"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,"+JSON.stringify(String(page))+");s.dispatchEvent(new Event('change',{bubbles:true}));})()");
   const edit=async(n,text,speaker)=>evaluate("(()=>{const t=document.querySelector('[name=text-segment-"+n+"]'),s=document.querySelector('[name=speaker-segment-"+n+"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(t,"+JSON.stringify(text)+");t.dispatchEvent(new Event('input',{bubbles:true}));Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,"+JSON.stringify(speaker)+");s.dispatchEvent(new Event('change',{bubbles:true}));})()");
   await until(async()=>await evaluate("document.querySelectorAll('[id^=pilot-language-segment-]').length===24"),"bounded transcript first page");
   await edit(1,"Synthetic corrected first","student");
   await selectPage(1);await until(async()=>await evaluate("Boolean(document.querySelector('[name=text-segment-25]'))"),"second page");
   await edit(25,"Synthetic corrected twenty fifth","teacher");
   await selectPage(0);await until(async()=>await evaluate("document.querySelector('[name=text-segment-1]')?.value==='Synthetic corrected first'&&document.querySelector('[name=speaker-segment-1]')?.value==='student'"),"retained first page draft");
   // One transient read failure, without altering the synthetic server or any data.
   await evaluate("(()=>{const prior=window.fetch;window.fetch=function(input,init){if(new URL(typeof input==='string'?input:input.url,location.href).pathname==='/api/d02'&&(!init?.method||init.method==='GET')){window.fetch=prior;return Promise.resolve(new Response(JSON.stringify({error:'Synthetic temporary read failure'}),{status:503,headers:{'Content-Type':'application/json'}}));}return prior.call(this,input,init);};return true;})()");
   await click("Actualizar evaluación");
   await until(async()=>await evaluate("document.body.innerText.includes('Último corte consultado, sin revalidar')&&document.body.innerText.includes('Synthetic temporary read failure')"),"temporary read failure is explicit");
   assert.equal(await evaluate("document.querySelector('[name=text-segment-1]')?.value"),"Synthetic corrected first");
   assert.equal(await evaluate("document.querySelector('[name=text-segment-1]')?.disabled"),true);
   assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Conservar revisión docente')?.disabled"),true);
   await click("Actualizar evaluación");
   await until(async()=>await evaluate("!document.body.innerText.includes('Último corte consultado, sin revalidar')&&document.querySelector('[name=text-segment-1]')?.value==='Synthetic corrected first'&&!document.querySelector('[name=text-segment-1]').disabled"),"verified refresh restores editing without losing draft");
   await selectPage(1);await until(async()=>await evaluate("document.querySelector('[name=text-segment-25]')?.value==='Synthetic corrected twenty fifth'&&document.querySelector('[name=speaker-segment-25]')?.value==='teacher'"),"off-page draft preserved across read failure");
   console.log("PASS_BROWSER_DRAFT_REVALIDATION: transient 503 preserves the in-memory transcript draft, disables writes, then re-enables after verified read.");
   await evaluate("(()=>{const a="+audioExpr+";a.pause();a.currentTime=1.925;})()");
   await click("Ubicar segmento actual");
   await until(async()=>await evaluate("document.querySelector('#pilot-language-segment-segment-65')?.getAttribute('aria-current')==='true'"),"locate off-page segment");
   assert.equal(await evaluate("document.querySelectorAll('[id^=pilot-language-segment-]').length"),17);
   await evaluate("(()=>{const s="+audioExpr+".closest('details').querySelector('select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'');s.dispatchEvent(new Event('change',{bubbles:true}));})()");
   await until(async()=>await evaluate("document.body.innerText.includes('Conserva o descarta los cambios de transcripción')&&Boolean("+audioExpr+")"),"unsaved review protected from source change");
   await viewport(390,844);await fit("long transcript mobile");
   await evaluate("document.querySelector('#pilot-language-segment-segment-65').closest('form').querySelector('[name=reviewed]').click()");
   await click("Conservar revisión docente");
   await until(async()=>await evaluate("document.body.innerText.includes('Registro privado recuperado.')"),"saved complete paged review");
   const review=await evaluate("(async()=>{const x=(await(await fetch('/api/d02')).json()).state.language.filter(e=>e.request.kind==='language-review').at(-1);return x.payload.segments;})()");
   assert.equal(review.length,65);assert.equal(review[0].text,"Synthetic corrected first");assert.equal(review[0].speaker,"student");assert.equal(review[24].text,"Synthetic corrected twenty fifth");assert.equal(review[24].speaker,"teacher");assert.equal(review[64].speaker,"unknown");assert.equal(review[64].startMs,1920);
   console.log("PASS_BROWSER_LONG_TRANSCRIPT_REVIEW: bounded pages, persistent in-memory draft, off-page playback locate, protected unsaved changes, mobile fit and complete 65-segment reviewed read-back; synthetic only.");
   const areas=[{id:"fluency-browser",goalIndex:0,criterion:"Synthetic audible flow",exercise:"Synthetic exercise",relevance:2,practiceUtility:1,taxonomy:"fluency"},{id:"narrative-browser",goalIndex:0,criterion:"Synthetic narrative criterion",exercise:"Synthetic exercise",relevance:2,practiceUtility:1,taxonomy:"narrative"}];
   assert.equal(await evaluate("(async()=>{const ds=(await(await fetch('/api/d02')).json()).state;return (await fetch('/api/d02',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'rubric',requestId:crypto.randomUUID(),expectedHead:ds.head,goalId:ds.goal.id,baseId:null,confirm:true,areas:"+JSON.stringify(areas)+"})})).status})()"),200);
   // A provider authorization is tied to the exact reviewed evidence and rubric.
   // A concurrent rubric revision must not retain the prior unchecked request.
   await click("Actualizar evaluación");
   const authField="document.querySelector('[name=authorizationReference]')";
   const consentField=authField+".form.querySelector('[name=externalProcessing]')";
   await until(async()=>await evaluate("Boolean("+authField+"&&!"+authField+".disabled)"),"analysis authorization form");
   await evaluate("(()=>{const t="+authField+";Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(t,'Synthetic authorization for previous rubric');t.dispatchEvent(new Event('input',{bubbles:true}));"+consentField+".click();return true;})()");
   assert.equal(await evaluate(consentField+".checked"),true);
   const revisedRubric=areas.map(a=>a.id==="narrative-browser"?{...a,criterion:"Synthetic revised narrative criterion"}:a);
   assert.equal(await evaluate("(async()=>{const ds=(await(await fetch('/api/d02')).json()).state;return (await fetch('/api/d02',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'rubric',requestId:crypto.randomUUID(),expectedHead:ds.head,goalId:ds.goal.id,baseId:ds.rubric.id,confirm:true,areas:"+JSON.stringify(revisedRubric)+"})})).status})()"),200);
   await click("Actualizar evaluación");
   await until(async()=>await evaluate("Boolean("+authField+"&&!"+authField+".disabled&&"+authField+".value===''&&!"+consentField+".checked)"),"changed rubric requires new explicit authorization");
   console.log("PASS_BROWSER_ANALYSIS_AUTHORIZATION_SCOPE: concurrent rubric revision clears previous provider authorization reference and confirmation; synthetic only.");
   const analysisResult=await evaluate("(async()=>{const s=(await(await fetch('/api/d02')).json()).state,rev=s.language.filter(e=>e.request.kind==='language-review'&&e.request.operation==='transcribe').at(-1);const r=await fetch('/api/d02/language',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'language-request',operation:'analyze',requestId:crypto.randomUUID(),expectedHead:s.head,goalId:s.goal.id,confirm:true,sourceId:"+JSON.stringify(sample.id)+",reviewId:rev.id,rubricId:s.rubric.id,blockIndex:0,authorizationReference:'Synthetic review fixture only',externalProcessing:true,supersedes:null,retryConfirmed:false})});if(!r.ok)throw Error('fixture analysis '+r.status);return (await r.json()).event;})()");
   assert.equal(analysisResult.payload.status,"completed");assert.equal(analysisResult.payload.findings.length,1);
   await navigate(base+"/expediente");
   const panel="Array.from(document.querySelectorAll('details')).find(d=>d.querySelector('summary')?.textContent.trim()==='Transcripción y análisis lingüístico')";
   await until(async()=>await evaluate("Boolean("+panel+")"),"linguistic panel ready");
   await evaluate(panel+".querySelector('summary').click()");
   const sourceSelect=async value=>evaluate("(()=>{const s="+panel+".querySelector('select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,"+JSON.stringify(value)+");s.dispatchEvent(new Event('change',{bubbles:true}));})()");
   await sourceSelect(sample.id);
   const note=panel+".querySelector('[name=teacherNote]')";
   const form=note+".form";
   const editAnalysis=async value=>evaluate("(()=>{const t="+note+";Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(t,"+JSON.stringify(value)+");t.dispatchEvent(new Event('input',{bubbles:true}));})()");
   await until(async()=>await evaluate("Boolean("+note+")"),"analysis review form");
   await evaluate(form+".querySelector('[name=finding]').click()");
   await editAnalysis("Synthetic retained interpretation");
   await evaluate(form+".querySelector('[name=reviewed]').click()");
   await editAnalysis("Synthetic updated interpretation");
   assert.equal(await evaluate(form+".querySelector('[name=reviewed]').checked"),false);
   await sourceSelect("");
   await until(async()=>await evaluate("document.body.innerText.includes('Conserva o descarta el borrador de análisis')&&"+note+".value==='Synthetic updated interpretation'"),"analysis draft protected from source switch");
   const concurrent=await evaluate("(async()=>{const s=(await(await fetch('/api/d02')).json()).state;const r=await fetch('/api/d02/language',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'language-review',operation:'analyze',requestId:crypto.randomUUID(),expectedHead:s.head,goalId:s.goal.id,confirm:true,resultId:"+JSON.stringify(analysisResult.id)+",baseId:null,reviewed:true,acceptedFindings:[],acceptedLessons:[],teacherNote:'Synthetic concurrent reviewed interpretation'})});if(!r.ok)throw Error('fixture concurrent review '+r.status);return (await r.json()).event.id;})()");
   assert.ok(concurrent);
   await click("Actualizar evaluación");
   await until(async()=>await evaluate("document.body.innerText.includes('La base de la revisión lingüística cambió')&&"+panel+".querySelector('textarea[readonly]')?.value==='Synthetic updated interpretation'"),"stale draft retained after concurrent review");
   assert.equal(await evaluate("Boolean(Array.from("+panel+".querySelectorAll('button')).find(b=>b.textContent.trim()==='Conservar análisis revisado'))"),false);
   await click("Descartar borrador de análisis");
   await until(async()=>await evaluate(note+"?.value==='Synthetic concurrent reviewed interpretation'"),"explicit discard loads verified review");
   await editAnalysis("Synthetic explicit revised interpretation");
   await evaluate(form+".querySelector('[name=reviewed]').click()");
   await click("Conservar análisis revisado");
   await until(async()=>await evaluate("document.body.innerText.includes('Registro privado recuperado.')&&"+note+"?.value==='Synthetic explicit revised interpretation'"),"explicit revision saved");
   const verified=await evaluate("(async()=>{const s=(await(await fetch('/api/d02')).json()).state;return s.language.filter(e=>e.request.kind==='language-review'&&e.request.operation==='analyze').map(e=>({base:e.request.baseId,note:e.payload.teacherNote}))})()");
   assert.deepEqual(verified,[{base:null,note:"Synthetic concurrent reviewed interpretation"},{base:concurrent,note:"Synthetic explicit revised interpretation"}]);
   await sourceSelect("");await until(async()=>await evaluate("!"+note),"saved review permits source switch");
   console.log("PASS_BROWSER_ANALYSIS_DRAFT: source change and concurrent review cannot erase or overwrite an unsaved analysis; changed text invalidates approval; explicit new revision preserves history.");
  }else{
  const current=()=>evaluate("Array.from(document.querySelectorAll('[data-audio-current=true]')).map(e=>e.id.replace('pilot-language-segment-',''))");
  const mediaState=()=>evaluate("(()=>{const a="+audioExpr+";return {ready:a.readyState,network:a.networkState,seeking:a.seeking,paused:a.paused,time:a.currentTime,error:a.error?.code??null,playError:a.dataset.fixturePlayError??null,buffered:Array.from({length:a.buffered.length},(_,i)=>[a.buffered.start(i),a.buffered.end(i)])}})()");
  // Exercise the native decoder before seeking. Metadata-only preload does not
  // guarantee that a paused seek can complete in headless Chromium.
  console.log("STAGE_BROWSER_TRANSCRIPT_SYNC: actual playback before seek");
  try{
   await evaluate("(()=>{const a="+audioExpr+";a.preload='auto';a.muted=true;void a.play().catch(e=>{a.dataset.fixturePlayError=e.name});return true})()");
   await until(async()=>{const a=await mediaState();return a.error===null&&a.playError===null&&!a.paused&&a.time>=0.12&&a.ready>=2;},"actual progressing playback");
   await until(async()=>{const a=await mediaState();return a.time>=0.65&&a.time<1.3&&(await current()).some(x=>x==="segment-2"||x==="segment-3");},"playback updates cue");
   assert.equal((await mediaState()).playError,null);
   await evaluate(audioExpr+".pause()");
   const seek=async(ms,expected)=>{
    await evaluate("(()=>{const a="+audioExpr+";a.pause();a.currentTime="+(ms/1000)+";return true;})()");
    await until(async()=>{const a=await mediaState();return !a.seeking&&a.ready>=2&&a.error===null&&Math.abs(a.time-ms/1000)<0.01;},"settled actual WAV seek at "+ms+" ms");
    await until(async()=>JSON.stringify(await current())===JSON.stringify(expected),"current segment at "+ms+" ms");
   };
   await seek(300,["segment-1"]);await seek(600,["segment-2"]);await seek(950,["segment-2","segment-3"]);await seek(1400,[]);await seek(1600,["segment-4"]);
   await click("Ubicar segmento actual");
   assert.equal(await evaluate("document.querySelector('#pilot-language-segment-segment-4').getAttribute('aria-current')"),"true");
   await seek(950,["segment-2","segment-3"]);
  }catch(e){console.error("SYNTHETIC_MEDIA_DIAGNOSTIC",JSON.stringify(await mediaState()));throw e;}
  await viewport(390,844);await fit("active transcript mobile");
  await evaluate("(()=>{const s="+audioExpr+".closest('details').querySelector('select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'');s.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await until(async()=>!(await evaluate("Boolean("+audioExpr+")"))&&(await current()).length===0,"source change clears cue");
  console.log("PASS_BROWSER_TRANSCRIPT_SYNC: compiled app, real synthetic WAV playback, exact boundary/overlap/gap, explicit locate, mobile fit and source reset; no ASR or learner certification.");
  // Independent form-level acceptance of the new reviewed measurements.
  console.log("STAGE_BROWSER_MEASUREMENT: prepare rubric");
  const areas=[{id:"fluency-browser",goalIndex:0,criterion:"Synthetic audible flow",exercise:"Synthetic exercise",relevance:2,practiceUtility:1,taxonomy:"fluency"},{id:"narrative-browser",goalIndex:0,criterion:"Synthetic narrative criterion",exercise:"Synthetic exercise",relevance:2,practiceUtility:1,taxonomy:"narrative"}];
  assert.equal(await evaluate("(async()=>{const ds=(await(await fetch('/api/d02')).json()).state;return (await fetch('/api/d02',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'rubric',requestId:crypto.randomUUID(),expectedHead:ds.head,goalId:ds.goal.id,baseId:null,confirm:true,areas:"+JSON.stringify(areas)+"})})).status})()"),200);
  assert.equal(await evaluate("(async()=>{const ds=(await(await fetch('/api/d02')).json()).state;return (await fetch('/api/d02',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'rubric-draft',requestId:crypto.randomUUID(),expectedHead:ds.head,goalId:ds.goal.id,baseId:ds.rubric.id,confirm:true,areas:"+JSON.stringify(areas)+"})})).status})()"),200);

  await navigate(base+"/expediente");
  await until(async()=>await evaluate("Boolean(Array.from(document.querySelectorAll('summary')).find(s=>s.textContent.trim()==='Crear o versionar rúbrica'))"),"rubric editor ready");
  await evaluate("Array.from(document.querySelectorAll('summary')).find(s=>s.textContent.trim()==='Crear o versionar rúbrica').click()");
  await click("Preparar revisión");
  const rubricForm="document.querySelector('[name=rubricReviewed]').form";
  await until(async()=>await evaluate("Boolean(document.querySelector('[name=rubricReviewed]'))"),"local rubric draft ready");
  await evaluate("(()=>{const x="+rubricForm+".querySelector('textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(x,'Synthetic local draft to retain');x.dispatchEvent(new Event('input',{bubbles:true}));})()");
  assert.equal(await evaluate(rubricForm+".closest('details').querySelector('input[type=file]').disabled"),true);
  assert.equal(await evaluate("Array.from("+rubricForm+".closest('details').querySelectorAll('button')).find(b=>b.textContent.startsWith('Revisar borrador privado')).disabled"),true);
  assert.equal(await evaluate(rubricForm+".querySelector('textarea').value"),"Synthetic local draft to retain");
  await evaluate("document.querySelector('[name=rubricReviewed]').click()");
  await click("Añadir criterio");
  assert.equal(await evaluate("document.querySelector('[name=rubricReviewed]').checked"),false);
  await click("Descartar borrador de rúbrica");
  await until(async()=>await evaluate("!Array.from(document.querySelectorAll('summary')).find(s=>s.textContent.trim()==='Crear o versionar rúbrica').parentElement.querySelector('input[type=file]').disabled"),"explicit discard restores import");
  console.log("PASS_BROWSER_RUBRIC_DRAFT: active local rubric protected from file import and saved draft replacement; change of criteria invalidates approval.");
  const setFields=async(selector,fields)=>evaluate("(()=>{const f=document.querySelector("+JSON.stringify(selector)+").form;for(const [k,v] of Object.entries("+JSON.stringify(fields)+")){const el=f.elements.namedItem(k);if(!el)throw Error('Missing form field '+k);el.value=v;}return true;})()");
  const fillObservation=async(area,measurement,count)=>{
   await until(async()=>await evaluate("Boolean(document.querySelector('[name=productionId]'))"),"observation form");
   await evaluate("(()=>{const f=document.querySelector('[name=productionId]').form,s=Array.from(f.querySelectorAll('select')).find(x=>!x.name&&x.closest('label')?.textContent.startsWith('Original verificado'));if(!s)throw Error('Original select missing');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,"+JSON.stringify(sample.id)+");s.dispatchEvent(new Event('change',{bubbles:true}));return true;})()");
   await until(async()=>await evaluate("Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()==='Registrar observación'&&!b.disabled)"),"selected original");
   if(measurement){
    await accessibleName('audio[aria-label="Escuchar original para la observación"]',"Escuchar original para la observación");
    await evaluate("document.querySelector('[name=fluency-enabled]').click()");
    await until(async()=>await evaluate("Boolean(document.querySelector('[name=fluency-words]'))"),"manual measurement fields");
   }
   await setFields("[name=productionId]",{areaId:area,productionId:"fixture-browser-production",taskClass:"narrative",context:"Comparable synthetic narration",modality:"oral",comparisonKey:"fixture-browser-compare",order:"1",startMs:"100",endMs:"1900",language:"Spanish",help:"none",speaker:"student",attribution:"teacher-reviewed",quality:"adequate",coverage:"complete",opportunity:"eligible",outcome:"difficulty",independent:"yes",impact:"1",reason:"Synthetic form fixture only",...(measurement?{"fluency-words":"3","fluency-threshold":"250","fluency-pauses":"800,1100"}:{})});
   if(measurement)await evaluate("document.querySelector('[name=fluency-reviewed]').click()");
   await evaluate("document.querySelector('[name=listened]').click()");
   if(measurement){
    const sourceExpr="Array.from(document.querySelector('[name=productionId]').form.querySelectorAll('select')).find(x=>!x.name&&x.closest('label')?.textContent.startsWith('Original verificado'))";
    const changeSource=async value=>evaluate("(()=>{const s="+sourceExpr+";Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,"+JSON.stringify(value)+");s.dispatchEvent(new Event('change',{bubbles:true}));})()");
    await changeSource("");await changeSource(sample.id);
    assert.equal(await evaluate("document.querySelector('[name=listened]').checked||document.querySelector('[name=fluency-reviewed]').checked"),false);
    assert.equal(await evaluate("document.querySelector('[name=productionId]').value"),"fixture-browser-production");
    await evaluate("document.querySelector('[name=fluency-reviewed]').click();document.querySelector('[name=listened]').click()");
    await evaluate("(()=>{const x=document.querySelector('[name=endMs]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(x,'1800');x.dispatchEvent(new Event('input',{bubbles:true}));})()");
    assert.equal(await evaluate("document.querySelector('[name=listened]').checked||document.querySelector('[name=fluency-reviewed]').checked"),false);
    await setFields("[name=productionId]",{endMs:"1900"});
    await evaluate("document.querySelector('[name=fluency-reviewed]').click();document.querySelector('[name=listened]').click()");
    console.log("PASS_BROWSER_OBSERVATION_REVIEW: original and interval changes invalidate listening and fluency attestations without erasing draft fields.");
   }
   assert.equal(await evaluate("document.querySelector('[name=productionId]').form.checkValidity()"),true,"valid observation form");
   await click("Registrar observación");
   await until(async()=>await evaluate("document.body.innerText.includes("+JSON.stringify(count+" observaciones vigentes")+")"),"saved observation "+count);
  };
  await fillObservation("fluency-browser",true,1);
  const measured=await evaluate("(async()=>{const s=(await(await fetch('/api/d02')).json()).state;const p=s.observations.find(o=>o.payload.areaId==='fluency-browser').payload;return {measurement:p.fluencyEvidence,sha:p.sourceSha256}})()");
  assert.equal(measured.sha,digest);assert.equal(measured.measurement.wordsPerMinute,100);assert.equal(measured.measurement.pauseTimeMs,300);assert.equal(measured.measurement.scope,"private-descriptive-not-scored");
  assert.ok(await evaluate("document.body.innerText.includes('Medición manual:')"));
  await fillObservation("narrative-browser",false,2);
  console.log("STAGE_BROWSER_MEASUREMENT: run and reviewed publication");
  await click("Calcular y conservar corrida privada");
  await until(async()=>await evaluate("document.querySelectorAll('input[name=cohort]').length===2&&Boolean(document.querySelector('input[name=relationship]'))"),"two comparable cohorts and relationship");
  await until(async()=>await evaluate("document.querySelector('#goals-heading').closest('section').innerText.includes('Criterios y evidencia · Evidencia calculada para el corte vigente')"),"objective coverage visible at start of expediente");
  // Exercise the existing read-only algorithm laboratory from the actual UI.
  // Its experimental thresholds must not alter evidence, stored rules, or publication.
  const experiment='document.querySelector("#d02-experiment-heading").parentElement';
  const experimentState=()=>evaluate("(async()=>{const s=(await(await fetch('/api/d02')).json()).state;return {head:s.head,run:s.runs.at(-1),publication:s.publication,observations:s.observations,interventions:s.interventions}})()");
  const referenceCut=await experimentState();assert.ok(referenceCut.run?.payload?.inputSha256);
  const changeThreshold=async value=>evaluate("(()=>{const x="+experiment+".querySelector('select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(x,"+JSON.stringify(value)+");x.dispatchEvent(new Event('change',{bubbles:true}));return true;})()");
  await until(async()=>await evaluate("Boolean(document.querySelector('#d02-experiment-heading'))"),"local algorithm experiment");
  await changeThreshold("1");
  await click("Comparar variante con referencia");
  await until(async()=>await evaluate(experiment+".innerText.includes('Evidencia y denominadores sin cambios.')&&"+experiment+".innerText.includes('Producciones para corroborar: 2 → 1')"),"variant compared without changing evidence");
  assert.ok(await evaluate(experiment+".innerText.includes("+JSON.stringify(referenceCut.run.payload.inputSha256)+")&&"+experiment+".innerText.includes("+JSON.stringify(referenceCut.run.payload.resultSha256)+")"));
  assert.equal(await evaluate("Array.from("+experiment+".querySelectorAll('tbody tr')).filter(r=>r.innerText.includes('Cambió la decisión')).length"),2);
  assert.deepEqual(await experimentState(),referenceCut,"experimental comparison must not persist");
  await changeThreshold("3");
  assert.equal(await evaluate(experiment+".querySelector('[role=status]')===null"),true);
  await click("Restaurar referencia");
  await until(async()=>await evaluate(experiment+".innerText.includes('ninguno; se restauró la referencia.')"),"reference restored");
  assert.equal(await evaluate(experiment+".querySelector('select').value"),"2");
  assert.deepEqual(await experimentState(),referenceCut,"reference restoration must not persist");
  console.log("PASS_BROWSER_ALGORITHM_EXPERIMENT: variant changes two decisions without altering evidence, reference hashes, ledger, or publication; restoring reference preserves all stored state; synthetic only.");

  await evaluate("(()=>{const x=document.querySelector('input[name=relationship]');x.closest('details').querySelector('summary').click();for(const c of document.querySelectorAll('input[name=cohort]'))c.click();x.click();return true;})()");
  await until(async()=>await evaluate("Boolean(document.querySelector('[name=relationship-note-0]'))"),"reviewed interpretation fields");
  await setFields("[name=teacherNote]",{"relationship-note-0":"Synthetic teacher relation only","relationship-limits-0":"Synthetic coobservation is not causality.",teacherNote:"Synthetic reviewed report",nextStep:"Synthetic next action",exercise:"Synthetic exercise",successMeasure:"Synthetic comparable task",objective:"Synthetic objective",rationale:"Synthetic evidence rationale",steps:"Synthetic first step",materials:"None",planEvidence:"Synthetic original",planComparison:"Same task and context"});
  await evaluate("(()=>{const f=document.querySelector('[name=teacherNote]').form;const c=f.querySelector('[name=publicationReviewed]');if(!c)throw Error('Publication confirmation missing');c.click();return true;})()");
  await evaluate("(()=>{const x=document.querySelector('#publication-note');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(x,'Synthetic revised report text');x.dispatchEvent(new Event('input',{bubbles:true}));})()");
  assert.equal(await evaluate("document.querySelector('[name=publicationReviewed]').checked"),false);
  await setFields("[name=teacherNote]",{teacherNote:"Synthetic reviewed report"});
  await evaluate("document.querySelector('[name=publicationReviewed]').click()");
  console.log("PASS_BROWSER_PUBLICATION_REVIEW: changing report text invalidates previous sharing confirmation.");
  assert.equal(await evaluate("document.querySelector('[name=teacherNote]').form.checkValidity()"),true,"valid reviewed publication form");
  await click("Guardar borrador privado");
  await until(async()=>await evaluate("document.body.innerText.includes('Borrador de informe guardado y recuperado. No compartido.')&&document.querySelector('#report-exact-draft').innerText.includes('Synthetic reviewed report')"),"private exact draft recovered");
  const reportDraftCut=await evaluate("(async()=>{const s=(await(await fetch('/api/d02')).json()).state;return {draft:s.reportDraft,publication:s.publication};})()");assert.equal(reportDraftCut.publication,null);assert.equal(reportDraftCut.draft.version,1);assert.equal(reportDraftCut.draft.author,"owner");assert.equal(reportDraftCut.draft.payload.teacherNote,"Synthetic reviewed report");
  assert.equal(await evaluate("Array.from(document.querySelectorAll('#report-exact-draft button')).find(b=>b.textContent.includes('Publicar borrador exacto')).disabled"),true);
  await click("Actualizar evaluación");await until(async()=>await evaluate("Boolean(document.querySelector('#report-exact-draft')?.innerText.includes('Synthetic reviewed report')&&document.querySelector('#report-draft-confirm')&&!document.querySelector('#report-draft-confirm').disabled&&document.querySelector('#d02-heading').closest('section').getAttribute('aria-busy')==='false')"),"exact draft survives completed private refresh and review becomes available");
  await evaluate("document.querySelector('#report-draft-confirm').click()");assert.equal(await evaluate("document.querySelector('#report-draft-confirm').checked"),true,"explicit confirmation must be accepted after refresh");
  await click("Publicar borrador exacto");
  await until(async()=>await evaluate("document.body.innerText.includes('Informe revisado publicado y recuperado.')"),"published reviewed report");
  const reviewedCut=await evaluate("(async()=>{const s=(await(await fetch('/api/d02')).json()).state;return s.reportHistory.find(x=>x.id===s.publication.id);})()");assert.equal(reviewedCut.version,1);assert.equal(reviewedCut.author,"owner");assert.equal(reviewedCut.payload.teacherNote,reportDraftCut.draft.payload.teacherNote);
  console.log("PASS_BROWSER_REPORT_DRAFT_VERSION: exact private annotated draft persisted, refreshed and explicitly published, review version/date retained.");
  // A withdrawal confirmation is valid only for the exact publication observed.
  const withdrawal="document.querySelector('[name=withdrawReviewed]')";
  await until(async()=>await evaluate("Boolean("+withdrawal+")"),"withdrawal form");
  await evaluate(withdrawal+".click()");
  assert.equal(await evaluate(withdrawal+".checked"),true);
  const replacedPublication=await evaluate("(async()=>{const s=(await(await fetch('/api/d02')).json()).state;const old=s.publication;const {draftId,...reviewedRequest}=old.request;const r=await fetch('/api/d02',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...reviewedRequest,requestId:crypto.randomUUID(),expectedHead:s.head,baseId:old.id})});if(!r.ok)throw Error('replacement publication '+r.status);return {old:old.id,next:(await r.json()).event.id}})()");
  assert.notEqual(replacedPublication.old,replacedPublication.next);
  await click("Actualizar evaluación");
  await until(async()=>await evaluate("Boolean("+withdrawal+"&&!"+withdrawal+".checked&&!"+withdrawal+".disabled)"),"replacement requires fresh withdrawal confirmation");
  const stillPublished=await evaluate("(async()=> (await(await fetch('/api/d02')).json()).state.publication.id)()");
  assert.equal(stillPublished,replacedPublication.next);
  console.log("PASS_BROWSER_WITHDRAWAL_SCOPE: concurrent report replacement clears prior withdrawal confirmation and preserves new publication; synthetic only.");
  const versions=await evaluate("(async()=> (await(await fetch('/api/d02')).json()).state.reportHistory)()");assert.equal(versions.find(x=>x.id===replacedPublication.old).status,"superseded");assert.equal(versions.find(x=>x.id===replacedPublication.next).version,2);assert.equal(versions.find(x=>x.id===replacedPublication.next).status,"published");
  await evaluate("document.querySelector('#report-review-history details summary').click()");await until(async()=>await evaluate("document.querySelector('#report-review-history').innerText.includes('Versión 2 · Publicado')&&document.querySelector('#report-review-history').innerText.includes('Versión 1 · Sustituido')"),"persistent report review history");await evaluate("document.querySelector('#report-review-history details summary').click()");console.log("PASS_BROWSER_REPORT_REVIEW_HISTORY: stable version order, teacher and date, superseded cut and preserved original annotation.");
  // Exercise the private general and filtered catalogue in the actual teacher UI.
  const catalogUI="Array.from(document.querySelectorAll('details')).find(x=>x.querySelector('summary')?.textContent==='Catálogo de áreas de oportunidad')";
  await until(async()=>await evaluate("Boolean("+catalogUI+")"),"owner catalogue available");
  await evaluate(catalogUI+".querySelector('summary').click()");
  await until(async()=>await evaluate("("+catalogUI+".querySelector('select')?.options.length??0)>1&&"+catalogUI+".innerText.includes('Categorización congelada')"),"teacher general catalogue and approved cut");
  const selectedStudent=await evaluate(catalogUI+".querySelector('select').options[1].value");assert.ok(selectedStudent);
  await evaluate("(()=>{const x="+catalogUI+".querySelector('select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(x,"+JSON.stringify(selectedStudent)+");x.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await until(async()=>await evaluate(catalogUI+".querySelectorAll('article.pilot-sample').length===1&&"+catalogUI+".querySelector('select').value==="+JSON.stringify(selectedStudent)),"filtered catalogue displays one assignment");
  await evaluate(catalogUI+".querySelector('summary').click()");
  console.log("PASS_BROWSER_CATALOG: assigned teacher catalogue general and individual, frozen reviewed cut; synthetic only.");
  await click("Ver como estudiante");await click("Consultar vista");await until(async()=>await evaluate("document.body.innerText.includes('Solo consulta')&&Boolean(document.querySelector('[data-abdf-print-content]'))"),"owner preview of published report");
  await evaluate("(()=>{const old=document.body.appendChild;document.body.appendChild=function(n){const r=old.call(this,n);if(n instanceof HTMLIFrameElement&&n.hasAttribute('data-abdf-report-print-frame')){n.contentWindow.print=()=>{const d=n.contentDocument;window.__abdfPrint={text:d.body.textContent,html:d.body.innerHTML,styles:d.head.querySelector('style')?.textContent};n.contentWindow.dispatchEvent(new Event('afterprint'));};}return r;};return true;})()");
  await click("Imprimir informe");await until(async()=>await evaluate("Boolean(window.__abdfPrint)"),"teacher revalidated print");const teacherPrintReceipt=await evaluate("window.__abdfPrint");
  await click("Volver al expediente");await until(async()=>await evaluate("Boolean(document.querySelector('#d02-heading'))"),"return after teacher print");
  // Retain only the synthetic teacher session in the harness, not in the student page.
  const teacherCookies=await call("Network.getCookies",{urls:[base]});
  const teacherCookie=teacherCookies.cookies.find(c=>c.name==="learning_lab_session");assert.ok(teacherCookie);
  const teacherHeaders={Cookie:teacherCookie.name+"="+teacherCookie.value,Origin:base,"Content-Type":"application/json"};
  await call("Network.clearBrowserCookies");await navigate(base+"/practica");
  assert.equal(await evaluate("(async()=> (await fetch('/api/practice/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'fixture-student',password:'synthetic-student-rotated-42'})})).status)()"),200);
  await navigate(base+"/practica");
  await until(async()=>await evaluate("document.body.innerText.includes('Cómo se relacionan tus capacidades')&&document.body.innerText.includes('Synthetic coobservation is not causality.')"),"student safe relation projection");
  const reportView=await evaluate("(async()=> (await(await fetch('/api/practice/report')).json()))()");assert.equal(reportView.catalog.status,"published");
  await until(async()=>await evaluate("document.body.innerText.includes('Categorización autorizada por tu docente')"),"visible frozen category publication");
  const report=reportView.report;
  assert.equal(report.review.version,2);assert.equal(report.review.author,"owner");assert.ok(await evaluate("document.querySelector('[data-abdf-print-content]').innerText.includes('Informe v2 · Revisado por docente')"));
  assert.equal(report.relationships.length,1);assert.equal(report.relationships[0].productionCount,1);
  const comparisonRows=await evaluate("Array.from(document.querySelectorAll('[data-report-comparison]')).map(e=>Array.from(e.querySelectorAll('[data-comparison-phase]')).map(r=>({phase:r.dataset.comparisonPhase,text:r.innerText})))");
  assert.equal(comparisonRows.length,report.items.filter(x=>x.series).length);let compIndex=0;for(const item of report.items.filter(x=>x.series)){const group=comparisonRows[compIndex++];assert.deepEqual(group.map(x=>x.phase),["base","new","followup"]);for(const row of group){const p=item.series.filter(s=>s.phase===row.phase);const n=p.reduce((sum,x)=>sum+x.denominator,0),s=p.reduce((sum,x)=>sum+x.successes,0);if(n)assert.ok(row.text.includes(s+"/"+n+" logros"));else assert.ok(row.text.includes("Sin oportunidades comparables acreditadas"));}}
  console.log("PASS_BROWSER_LONGITUDINAL_COMPARISON: exact reviewed denominators, missing phases explicit, same report for both roles.");
  assert.equal(report.relationships[0].scope,"reviewed-coobservation-not-causality");
  assert.ok(!JSON.stringify(report).includes("fluencyEvidence")&&!JSON.stringify(report).includes("sourceSha256")&&!JSON.stringify(report).includes("narrativeCohort"));
  assert.equal(await evaluate("document.body.innerText.includes('Medición manual:')"),false);
  assert.equal(await evaluate("document.body.innerText.includes('Criterios y evidencia · Evidencia calculada')"),false);
  await viewport(390,844);await fit("student relation mobile");await viewport(1440,900);await fit("student relation desktop");
  // Intercept only the native print dialog of the isolated frame. No private
  // workspace or unsaved controls may enter the printable document.
  await evaluate("(()=>{const old=document.body.appendChild;document.body.appendChild=function(n){const r=old.call(this,n);if(n instanceof HTMLIFrameElement&&n.hasAttribute('data-abdf-report-print-frame')){n.contentWindow.print=()=>{const d=n.contentDocument;window.__abdfPrint={text:d.body.textContent,html:d.body.innerHTML,styles:d.head.querySelector('style')?.textContent};n.contentWindow.dispatchEvent(new Event('afterprint'));};}return r;};return true;})()");
  await click("Imprimir informe");await until(async()=>await evaluate("Boolean(window.__abdfPrint)"),"verified report print frame");
  const printReceipt=await evaluate("window.__abdfPrint");assert.ok(printReceipt.text.includes("ABDF")&&printReceipt.text.includes("Synthetic coobservation is not causality.")&&printReceipt.text.includes("Objetivo v"+report.goalVersion)&&printReceipt.text.includes("Criterios v"+report.rubricVersion));
  assert.ok(printReceipt.text.includes(report.teacherNote)&&printReceipt.text.includes(report.nextStep));assert.ok(!/<(?:button|input|textarea|audio|iframe|script)\b/i.test(printReceipt.html));assert.ok(!printReceipt.text.includes("fixture-student")&&!printReceipt.text.includes("Compartir mi decisión"));assert.match(printReceipt.styles,/@page/);
  assert.equal(await evaluate("document.querySelector('[data-abdf-report-print-frame]')===null"),true);
  assert.equal(printReceipt.text,teacherPrintReceipt.text,"exact same report printed by assigned teacher and student");assert.ok(printReceipt.text.includes("Comparación con la línea base"));
  assert.ok(report.exercise&&report.plan&&report.successMeasure);for(const value of [report.exercise,report.successMeasure,report.plan.objective,report.plan.rationale,...report.plan.steps,report.plan.materials,report.plan.evidence,report.plan.comparison])assert.ok(printReceipt.text.includes(value),"approved printable exercise contains "+value);
  const printTarget=await call("Target.createTarget",{url:"about:blank",background:true});
  try{const {sessionId}=await call("Target.attachToTarget",{targetId:printTarget.targetId,flatten:true});await call("Page.enable",{},sessionId);const tree=await call("Page.getFrameTree",{},sessionId);await call("Page.setDocumentContent",{frameId:tree.frameTree.frame.id,html:"<!doctype html><html lang=es><head><meta charset=utf-8><style>"+printReceipt.styles+"</style></head><body>"+printReceipt.html+"</body></html>"},sessionId);const printed=await call("Page.printToPDF",{printBackground:true,preferCSSPageSize:true},sessionId);const pdf=Buffer.from(printed.data,"base64");assert.equal(pdf.subarray(0,5).toString(),"%PDF-");assert.ok(pdf.length>2000&&pdf.includes(Buffer.from("%%EOF")),"Chromium produced a complete printable synthetic report");console.log("PASS_BROWSER_REPORT_PDF: native Chromium renders the exact isolated synthetic printable content to PDF.");}finally{await call("Target.closeTarget",{targetId:printTarget.targetId});}
  await evaluate("(()=>{window.__abdfPrint=null;const old=window.fetch;window.fetch=async function(input,init){const r=await old.call(this,input,init);if(new URL(typeof input==='string'?input:input.url,location.href).pathname==='/api/practice/report'&&r.ok){window.fetch=old;const d=await r.clone().json();d.report={status:'review-required'};d.planDecision=null;return new Response(JSON.stringify(d),{headers:{'Content-Type':'application/json'}});}return r;};return true;})()");
  await click("Imprimir informe");await until(async()=>await evaluate("document.body.innerText.includes('El corte cambió o no pudo confirmarse')"),"unconfirmed report cannot print");assert.equal(await evaluate("window.__abdfPrint"),null);
  await click("Actualizar informe");await until(async()=>await evaluate("document.body.innerText.includes('Synthetic coobservation is not causality.')"),"restore exact report after denied print");
  console.log("PASS_BROWSER_REPORT_PRINT: current reviewed report, exact version and text, isolated print frame, no controls or private workspace, changed cut refused; synthetic dialog interception only.");
  await corruptExchangeReceipt("plan-decision","note","Synthetic altered note");
  await click("Compartir mi decisión");
  await until(async()=>await evaluate("document.body.innerText.includes('No se recibió un comprobante coincidente')"),"altered decision note rejected");
  await corruptExchangeReceipt("plan-decision","baseDecisionId","fixture_wrong_base");
  await click("Reintentar misma decisión");
  await until(async()=>await evaluate("document.body.innerText.includes('No se recibió un comprobante coincidente')"),"altered decision predecessor rejected");
  await click("Reintentar misma decisión");
  await until(async()=>await evaluate("document.body.innerText.includes('Plan acordado.')&&Array.from(document.querySelectorAll('option')).some(o=>o.textContent==='Práctica acordada')"),"student agreed practice available");
  console.log("PASS_BROWSER_PLAN_RECEIPT_SCOPE: altered note and decision predecessor refused; exact retry recovers the persisted agreement.");
  // Same student session, second isolated caller changes the agreement while UI stays open.
  const studentPlanCookies=await call("Network.getCookies",{urls:[base]});
  const studentPlanHeaders={Cookie:studentPlanCookies.cookies.map(c=>c.name+"="+c.value).join("; "),Origin:base,"Content-Type":"application/json"};
  const agreedView=await(await fetch(base+"/api/practice/report",{headers:studentPlanHeaders})).json();
  assert.equal(agreedView.planDecision.decision,"agree");assert.equal(agreedView.planDecision.planId,report.planId);
  const adjust=await fetch(base+"/api/practice/exchange",{method:"POST",headers:studentPlanHeaders,body:JSON.stringify({kind:"plan-decision",requestId:crypto.randomUUID(),sampleId:null,planId:report.planId,baseDecisionId:agreedView.planDecision.id,decision:"request-change",note:"Synthetic changed agreement",share:true})});assert.equal(adjust.status,200);
  await evaluate("window.dispatchEvent(new Event('focus'))");
  await until(async()=>await evaluate("document.body.innerText.includes('Has solicitado revisar el plan.')&&!Array.from(document.querySelectorAll('option')).some(o=>o.textContent==='Práctica acordada')"),"same-cut adjustment removes agreed practice");
  await click("Compartir mi decisión");
  await until(async()=>await evaluate("document.body.innerText.includes('Plan acordado.')&&Array.from(document.querySelectorAll('option')).some(o=>o.textContent==='Práctica acordada')"),"re-agreement uses updated exact base");
  const afterAgree=await(await fetch(base+"/api/practice/report",{headers:studentPlanHeaders})).json();assert.equal(afterAgree.planDecision.decision,"agree");assert.notEqual(afterAgree.planDecision.id,agreedView.planDecision.id);
  console.log("PASS_BROWSER_SHARED_REPORT_CUT: one coordinated read for report, exact current decision and practice; other caller adjusts then UI re-agrees from fresh base.");
  // Same authorized exercise is also available as a digital oral practice.
  const exerciseTask="plan-"+report.planId+":"+afterAgree.planDecision.id;
  const chooseExercise=async(value)=>evaluate("(()=>{const el=document.querySelector('#practice-task');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,"+JSON.stringify(value)+");el.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await chooseExercise(exerciseTask);
  const digitalText=await until(async()=>await evaluate("(()=>{const p=document.querySelector('#practice-evidence');return p.querySelector('#practice-task').value==="+JSON.stringify(exerciseTask)+"?p.innerText:null;})()"),"approved digital exercise selected");
  for(const value of [report.exercise,...report.plan.steps,report.plan.materials,report.successMeasure])assert.ok(digitalText.includes(value),"exact digital practice content "+value);
  await evaluate("(()=>{document.querySelector('#practice-evidence').querySelectorAll('input[type=checkbox]').forEach(c=>{if(!c.checked)c.click()});})()");
  const exerciseBytes=wav(6400),exerciseDigest=sha(exerciseBytes);
  await evaluate("(()=>{const el=document.querySelector('#practice-evidence input[type=file]'),tr=new DataTransfer();tr.items.add(new File([Uint8Array.from(atob("+JSON.stringify(exerciseBytes.toString("base64"))+"),c=>c.charCodeAt(0))],'synthetic-exercise.wav',{type:'audio/wav'}));el.files=tr.files;el.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await until(async()=>await evaluate("Boolean(document.querySelector('.pilot-draft audio')?.readyState>=1)"),"digital exercise local evidence");await click("Compartir con mi docente");
  await until(async()=>await evaluate("document.body.innerText.includes('Muestra recibida y comprobada')&&!document.querySelector('.pilot-draft audio')"),"digital exercise receipt");
  const exerciseSamples=(await(await fetch(base+"/api/practice/samples",{headers:studentPlanHeaders})).json()).samples.filter(s=>s.sha256===exerciseDigest);assert.equal(exerciseSamples.length,1);const exerciseReceipt=exerciseSamples[0];assert.equal(exerciseReceipt.task,"plan-"+report.planId);assert.equal(exerciseReceipt.planAgreementId,afterAgree.planDecision.id);
  const teacherExercise=await fetch(base+"/api/practice/audio/"+encodeURIComponent(exerciseReceipt.id),{headers:teacherHeaders});assert.equal(teacherExercise.status,200);assert.equal(sha(Buffer.from(await teacherExercise.arrayBuffer())),exerciseDigest);
  await chooseExercise("john4-well-v1");
  console.log("PASS_BROWSER_EXERCISE_MODALITY: exact published exercise instructions, objective, materials, evidence and evaluation in native printable report; same agreed digital oral task and exact private attempt receipt, teacher readback; synthetic only.");
  // Exercise the actual learner feedback form and the teacher's assigned
  // feedback channel. Opinion must not become measured achievement.
  const beforeOpinion=(await(await fetch(base+"/api/d02",{headers:teacherHeaders})).json()).state;
  const decisionForm="Array.from(document.querySelectorAll('form')).find(f=>Array.from(f.querySelectorAll('button')).some(b=>b.textContent.trim()==='Compartir mi decisión'))";
  const changeDecision=async(value)=>evaluate("(()=>{const el="+decisionForm+".querySelector('select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,"+JSON.stringify(value)+");el.dispatchEvent(new Event('change',{bubbles:true}));return true;})()");
  const changeComment=async(value)=>evaluate("(()=>{const el="+decisionForm+".querySelector('textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,"+JSON.stringify(value)+");el.dispatchEvent(new Event('input',{bubbles:true}));return true;})()");
  await changeDecision("request-change");
  await until(async()=>await evaluate(decisionForm+".querySelector('textarea').required&&"+decisionForm+".querySelector('button').disabled"),"adjustment requires explanation");
  const opinion="Synthetic feedback: useful practice, difficult transition; suggest shorter turns.";
  await changeComment(opinion);
  await click("Compartir mi decisión");
  await until(async()=>await evaluate("document.body.innerText.includes('Has solicitado revisar el plan.')&&document.body.innerText.includes("+JSON.stringify(opinion)+")"),"learner explanation persisted");
  const adjustedView=await(await fetch(base+"/api/practice/report",{headers:studentPlanHeaders})).json();
  assert.equal(adjustedView.planDecision.decision,"request-change");assert.equal(adjustedView.planDecision.note,opinion);
  assert.deepEqual(adjustedView.report,afterAgree.report,"learner opinion cannot change the reviewed publication");
  const teacherExchange=await(await fetch(base+"/api/practice/exchange",{headers:teacherHeaders})).json();
  const receivedOpinion=teacherExchange.items.filter(x=>x.kind==="plan-decision"&&x.id===adjustedView.planDecision.id);
  assert.equal(receivedOpinion.length,1);assert.equal(receivedOpinion[0].note,opinion);assert.equal(receivedOpinion[0].baseDecisionId,afterAgree.planDecision.id);
  const teacherFeedbackRequest={kind:"feedback",requestId:crypto.randomUUID(),sampleId:sample.id,observation:"Synthetic teacher response: review the reported difficulty against evidence.",nextStep:"Request more independent evidence before changing the measurement.",action:"more-evidence",share:true};
  const teacherFeedbackResponse=await fetch(base+"/api/practice/exchange",{method:"POST",headers:teacherHeaders,body:JSON.stringify(teacherFeedbackRequest)});assert.equal(teacherFeedbackResponse.status,200);
  const teacherFeedbackRecord=(await teacherFeedbackResponse.json()).item;
  const studentExchange=await(await fetch(base+"/api/practice/exchange",{headers:studentPlanHeaders})).json();
  assert.deepEqual(studentExchange.items.filter(x=>x.id===teacherFeedbackRecord.id),[teacherFeedbackRecord]);
  await evaluate("window.dispatchEvent(new Event('abdf-exchange-updated'))");
  await until(async()=>await evaluate("document.body.innerText.includes("+JSON.stringify(teacherFeedbackRequest.observation)+")&&document.body.innerText.includes("+JSON.stringify(teacherFeedbackRequest.nextStep)+")"),"student reads teacher response");
  const afterOpinion=(await(await fetch(base+"/api/d02",{headers:teacherHeaders})).json()).state;
  for(const field of ["observations","runs","interventions","publication"])assert.deepEqual(afterOpinion[field],beforeOpinion[field],"feedback must not mutate measured evidence: "+field);
  await changeDecision("agree");await click("Compartir mi decisión");
  await until(async()=>await evaluate("document.body.innerText.includes('Plan acordado.')&&Array.from(document.querySelectorAll('option')).some(o=>o.textContent==='Práctica acordada')"),"agreement restored from exact adjustment");
  const restoredView=await(await fetch(base+"/api/practice/report",{headers:studentPlanHeaders})).json();
  assert.equal(restoredView.planDecision.decision,"agree");assert.deepEqual(restoredView.report,afterAgree.report);
  console.log("PASS_BROWSER_LEARNER_PRACTICE_FEEDBACK: actual learner difficulty and suggestion form, assigned teacher response, exact shared readback, agreement lineage and unchanged reviewed measurements; synthetic only.");
  const teacherState=await fetch(base+"/api/d02",{headers:teacherHeaders});assert.equal(teacherState.status,200);
  const ts=(await teacherState.json()).state;
  const withdraw=await fetch(base+"/api/d02",{method:"POST",headers:teacherHeaders,body:JSON.stringify({kind:"withdraw-publication",requestId:crypto.randomUUID(),expectedHead:ts.head,goalId:ts.goal.id,rubricId:ts.rubric.id,baseId:ts.publication.id,confirm:true})});
  assert.equal(withdraw.status,200,"synthetic teacher withdraws report while student remains open");
  await evaluate("window.dispatchEvent(new Event('focus'))");
  await until(async()=>await evaluate("document.querySelector('#report-heading').closest('section').innerText.includes('aún no ha compartido un informe revisado')&&!document.body.innerText.includes('Synthetic reviewed report')&&!Array.from(document.querySelectorAll('option')).some(o=>o.textContent==='Práctica acordada')"),"focus revalidates withdrawn report and agreed practice");
  assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()==='Compartir mi decisión')"),false);
  console.log("PASS_BROWSER_REVIEWED_MEASUREMENT: actual observation and publication forms, exact manual calculation, narrative relationship and student-only projection; synthetic evidence only.");
  console.log("PASS_BROWSER_REPORT_REVALIDATION: real teacher withdrawal with student page left open, focus refresh removes withdrawn report, practice and decision controls.");
  // After report withdrawal, establish a second non-overlapping synthetic
  // production in the narrative cohort. This tests the intervention form,
  // not a real pedagogical judgment or an actual learner.
  const beforeIntervention=(await(await fetch(base+"/api/d02",{headers:teacherHeaders})).json()).state;
  const firstNarrative=beforeIntervention.observations.find(o=>o.payload.areaId==="narrative-browser");assert.ok(firstNarrative);
  const second=await fetch(base+"/api/d02",{method:"POST",headers:teacherHeaders,body:JSON.stringify({...firstNarrative.request,requestId:crypto.randomUUID(),logicalId:crypto.randomUUID(),baseId:null,expectedHead:beforeIntervention.head,productionId:"fixture-browser-second-production",order:2,startMs:0,endMs:100,reason:"Synthetic second independent production"})});
  assert.equal(second.status,200,"second synthetic observation");
  const withSecond=(await second.json()).state;
  const calculated=await fetch(base+"/api/d02",{method:"POST",headers:teacherHeaders,body:JSON.stringify({kind:"run",requestId:crypto.randomUUID(),expectedHead:withSecond.head,goalId:withSecond.goal.id,rubricId:withSecond.rubric.id,confirm:true})});
  assert.equal(calculated.status,200,"updated private calculation");
  const newRun=(await calculated.json()).event;
  const target=newRun.payload.result.candidates.find(c=>c.areaId==="narrative-browser"&&c.state==="corroborated");assert.ok(target,"corroborated synthetic cohort");
  await call("Network.clearBrowserCookies");
  await navigate(base+"/expediente");
  assert.equal(await evaluate("(async()=> (await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'fixture-owner',password:'synthetic-owner-rotated-42'})})).status)()"),200);
  await navigate(base+"/expediente");
  const performed="document.querySelector('[name=performed]')";
  const interventionForm=performed+".form";
  await until(async()=>await evaluate("Boolean("+performed+")"),"eligible intervention form");
  const changeIntervention=async(name,value)=>evaluate("(()=>{const el="+interventionForm+".elements.namedItem("+JSON.stringify(name)+");Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,"+JSON.stringify(value)+");el.dispatchEvent(new Event(el instanceof HTMLSelectElement?'change':'input',{bubbles:true}));return true;})()");
  await changeIntervention("cohort",target.cohort);
  await changeIntervention("order",String(newRun.payload.input.cut+1));
  await changeIntervention("performedDate","2026-12-07");
  await changeIntervention("strategy","Synthetic strategy");
  await changeIntervention("exercise","Synthetic exercise");
  await changeIntervention("newTask","Synthetic task");
  await changeIntervention("effort","Synthetic preliminary effort");
  await evaluate(performed+".click()");
  assert.equal(await evaluate(performed+".checked"),true);
  await changeIntervention("effort","Synthetic revised effort");
  assert.equal(await evaluate(performed+".checked"),false);
  await evaluate(performed+".click()");
  await changeIntervention("performedDate","2026-12-06");
  assert.equal(await evaluate(performed+".checked"),false);
  await changeIntervention("performedDate","2026-12-07");
  await evaluate(performed+".click()");
  await changeIntervention("cohort","");
  assert.equal(await evaluate(performed+".checked"),false);
  await changeIntervention("cohort",target.cohort);
  assert.equal(await evaluate(performed+".checked"),false);
  await evaluate(performed+".click()");
  await click("Conservar intervención realizada");
  await until(async()=>await evaluate("document.body.innerText.includes('Intervención revisada')&&document.body.innerText.includes('Synthetic revised effort')"),"intervention read-back");
  const savedIntervention=await evaluate("(async()=>{const s=(await(await fetch('/api/d02')).json()).state;return s.interventions.at(-1).payload})()");
  assert.equal(savedIntervention.cohort,target.cohort);assert.equal(savedIntervention.effort,"Synthetic revised effort");assert.equal(savedIntervention.performedDate,"2026-12-07");assert.equal(savedIntervention.performed,true);
  console.log("PASS_BROWSER_INTERVENTION_ATTESTATION: edits to evidence, date and cohort invalidate performed confirmation; explicit reconfirmation and exact private read-back; synthetic only.");

  }
 }else if(process.env.ABDF_TEST_PEDAGOGY_PAUSED==="1"){
  await viewport(390,844);await navigate(base+"/practica");
  await until(async()=>await evaluate("Boolean(document.querySelector('#username'))"),"paused student sign-in");
  assert.equal(await authAs("student"),200);
  await navigate(base+"/practica");
  await until(async()=>await evaluate("document.body.innerText.includes('El registro está temporalmente pausado')&&document.body.innerText.includes('Los envíos están temporalmente pausados')"),"student read-only readiness");
  await evaluate("Array.from(document.querySelectorAll('summary')).find(e=>e.textContent.includes('Sugerir o modificar objetivos')).click()");
  assert.equal(await evaluate("document.querySelector('#goal-0-original')?.disabled"),true);
  assert.equal(await evaluate("document.querySelector('#exchange-word')?.disabled"),true);
  await evaluate("Array.from(document.querySelectorAll('summary')).find(e=>e.textContent.includes('Conversación privada')).click()");
  assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Enviar al docente')?.disabled"),true);
  assert.deepEqual(await evaluate("(async()=>{const goals=await (await fetch('/api/goals',{cache:'no-store'})).json(),exchange=await (await fetch('/api/practice/exchange',{cache:'no-store'})).json();const write=await fetch('/api/practice/exchange',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'message',requestId:crypto.randomUUID(),text:'Synthetic blocked write',share:true})});return [goals.writeMode,exchange.writeMode,goals.state.current,exchange.items.length,write.status]})()"),["anchor-required","anchor-required",null,0,409]);
  await fit("paused student mobile");
  await call("Network.clearBrowserCookies");await viewport(1440,900);await navigate(base+"/expediente");assert.equal(await authAs("owner"),200);
  await navigate(base+"/expediente");await until(async()=>await evaluate("document.body.innerText.includes('El registro está temporalmente pausado')&&document.body.innerText.includes('Los envíos están temporalmente pausados')"),"teacher read-only readiness");
  await evaluate("Array.from(document.querySelectorAll('summary')).find(e=>e.textContent.includes('Registrar propuesta docente')).click()");
  assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Preparar marco inicial de español oral')?.disabled"),true);
  assert.equal(await evaluate("document.querySelector('#exchange-observation')?.disabled"),true);
  assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Actualizar objetivos'))?.disabled"),false);
  await fit("paused teacher desktop");
  console.log("PASS_BROWSER_PEDAGOGY_PAUSED: actual compiled routes and no anchor; readable history, disabled writes, update remains available, direct write rejected.");
 }else{
 await viewport(390,844);await navigate(base+"/practica");
 await until(async()=>await evaluate("Boolean(document.querySelector('#username'))"),"student sign-in");
 await fit("student sign-in mobile");assert.equal(await authAs("student"),200);
 await navigate(base+"/practica");await until(async()=>await evaluate("Boolean(document.querySelector('#goals-heading')&&document.querySelector('#report-heading'))"),"student workspace");
 await until(async()=>await evaluate("document.body.innerText.includes('Sin objetivo acordado publicado')"),"empty student goals");
 assert.equal(await evaluate("document.querySelector('.pilot-workspace-title')?.textContent"),"Tu laboratorio personal");
 assert.equal(await evaluate("document.querySelectorAll('main h1').length"),1);
 assert.equal(await evaluate("Array.from(document.querySelectorAll('.pilot-section-nav a')).every(a=>Boolean(document.querySelector(a.hash)))"),true);
 assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Grabar mi relato'))?.disabled"),true);
 assert.equal(await evaluate("document.querySelector('#goals-heading').compareDocumentPosition(document.querySelector('#practice-evidence'))&Node.DOCUMENT_POSITION_FOLLOWING"),4);
 await fit("student workspace mobile");
 const checkGlyphs=async(names)=>{const r=await evaluate("(async()=>{const names="+JSON.stringify(names)+";const result=[];for(const n of names){const el=document.querySelector('.abdf-icon[data-glyph='+n+']');if(!el)return null;const s=getComputedStyle(el),box=el.getBoundingClientRect();const a=await fetch('/abdf/iconos/'+n+'.svg',{cache:'no-store'});result.push({name:n,hidden:el.getAttribute('aria-hidden'),mask:s.maskImage||s.webkitMaskImage,width:box.width,height:box.height,color:s.color,paint:s.backgroundColor,asset:a.ok&&(await a.text()).includes('0 0 24 24')});}return result;})()");
  assert.ok(r);for(const row of r){assert.equal(row.hidden,"true");assert.ok(row.mask.includes("/abdf/iconos/"+row.name+".svg")&&row.width>0&&row.height>0&&row.asset);assert.equal(row.paint,row.color);}
 };
 await checkGlyphs(["objetivo","grabar","muestras","mensajes"]);
 await accessibleName('#goals-heading',"Objetivos de aprendizaje");
 await accessibleName('button:has(.abdf-icon[data-glyph="grabar"])',"Grabar mi relato");

 // The actual service worker runs on secure loopback in this isolated browser.
 await until(async()=>await evaluate("Boolean(navigator.serviceWorker.controller)"),"active PWA worker");
 const publicCache=await evaluate("(async()=>{const keys=await caches.keys();const c=await caches.open('abdf-public-assets-v4');const assets=(await c.keys()).map(r=>new URL(r.url).pathname);return {keys,assets}})()");
 assert.ok(publicCache.keys.includes("abdf-public-assets-v4"));assert.ok(publicCache.assets.includes("/manifest.webmanifest"));
 assert.ok(publicCache.assets.every(p=>p==="/manifest.webmanifest"||p.startsWith("/abdf/")||p.startsWith("/_next/static/")));
 const sessionCache=await evaluate("(async()=>{await fetch('/api/practice/auth',{cache:'no-store'});await fetch('/api/goals',{cache:'no-store'});const c=await caches.open('abdf-public-assets-v4');return (await c.keys()).map(r=>new URL(r.url).pathname)})()");
 assert.ok(!sessionCache.some(p=>p.startsWith("/api/")||p==="/practica"||p==="/expediente"));
 console.log("PASS_BROWSER_PWA_PUBLIC_CACHE: actual secure-loopback worker activated; authenticated API reads and private navigation excluded from public asset cache.");
 await evaluate("Array.from(document.querySelectorAll('summary')).find(e=>e.textContent.includes('Sugerir o modificar objetivos')).click()");
 await until(async()=>await evaluate("Boolean(document.querySelector('#goal-0-original'))"),"goal editor");
 assert.equal(await evaluate("Boolean(document.querySelector('label[for=goal-0-original]'))"),true);
 await fit("student goal editor mobile");
 await viewport(1440,900);await fit("student desktop");
 // Existing contextual vocabulary exchange, not a new vocabulary module.
 const wordForm="document.querySelector('#exchange-word').form";
 const wordShare=wordForm+".elements.namedItem('exchangeShare')";
 const editWord=async(id,value)=>evaluate("(()=>{const x=document.getElementById("+JSON.stringify(id)+");Object.getOwnPropertyDescriptor(Object.getPrototypeOf(x),'value').set.call(x,"+JSON.stringify(value)+");x.dispatchEvent(new Event('input',{bubbles:true}));return true;})()");
 await until(async()=>await evaluate("Boolean(document.querySelector('#exchange-word')&&!document.querySelector('#exchange-word').disabled)"),"vocabulary exchange ready");
 await editWord("exchange-word","Synthetic initial word");await editWord("exchange-context","Synthetic initial context");
 await evaluate(wordShare+".click()");
 assert.equal(await evaluate(wordShare+".checked"),true);
 await editWord("exchange-context","Synthetic corrected context");
 assert.equal(await evaluate(wordShare+".checked"),false);
 assert.equal(await evaluate(wordForm+".querySelector('button[type=submit],button.button-primary').disabled"),true);
 await evaluate(wordShare+".click()");
 await editWord("exchange-word","Synthetic final word");
 assert.equal(await evaluate(wordShare+".checked"),false);
 await evaluate(wordShare+".click()");
 await corruptExchangeReceipt("word","context","Synthetic altered receipt");
 await click("Compartir palabra");
 await until(async()=>await evaluate("document.body.innerText.includes('No se recibió un comprobante coincidente')&&document.querySelector('#exchange-word').value==='Synthetic final word'&&document.querySelector('#exchange-context').value==='Synthetic corrected context'"),"wrong vocabulary receipt preserves draft");
 await click("Reintentar misma publicación");
 await until(async()=>await evaluate("document.body.innerText.includes('Palabra compartida y recuperada.')&&document.querySelector('#exchange-word').value===''"),"confirmed vocabulary write");
 const wordReadback=await evaluate("(async()=>{const d=await(await fetch('/api/practice/exchange')).json();return d.items.filter(x=>x.kind==='word')})()");
 assert.equal(wordReadback.length,1);assert.equal(wordReadback[0].word,"Synthetic final word");assert.equal(wordReadback[0].context,"Synthetic corrected context");assert.equal(wordReadback[0].sampleId,null);
 await navigate(base+"/practica");
 await until(async()=>await evaluate("document.querySelector('#exchange-heading').closest('section').innerText.includes('Synthetic final word')&&document.querySelector('#exchange-heading').closest('section').innerText.includes('Synthetic corrected context')"),"student vocabulary recovered after reload");
 console.log("PASS_BROWSER_CONTEXTUAL_VOCABULARY: editing word/context clears previous consent, explicit reconfirmation persists one exact entry, read-back and student reload; synthetic only.");

 const chatSummary="Array.from(document.querySelectorAll('summary')).find(s=>s.textContent.includes('Conversación privada'))";
 const chatPanel="("+chatSummary+").parentElement";
 const editMessage=async(value)=>evaluate("(()=>{const el="+chatPanel+".querySelector('textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,"+JSON.stringify(value)+");el.dispatchEvent(new Event('input',{bubbles:true}));return true;})()");
 await evaluate(chatSummary+".click()");
 await until(async()=>await evaluate(chatPanel+".innerText.includes('No hay mensajes todavía.')&&!"+chatPanel+".querySelector('textarea').disabled"),"confirmed empty conversation");
 await editMessage("Synthetic student message through UI");
 // Lose only the successful POST response, leaving the real fixture write intact.
 await evaluate("(()=>{const prior=window.fetch;window.fetch=async function(input,init){const r=await prior.call(this,input,init);if(new URL(typeof input==='string'?input:input.url,location.href).pathname==='/api/practice/exchange'&&init?.method==='POST'&&r.ok){window.fetch=prior;return new Response(JSON.stringify({error:'Synthetic lost receipt'}),{status:503,headers:{'Content-Type':'application/json'}});}return r;};return true;})()");
 await click("Enviar al docente");
 await until(async()=>await evaluate(chatPanel+".innerText.includes('Synthetic lost receipt')"),"lost receipt shown");
 assert.equal(await evaluate(chatPanel+".querySelector('textarea').value"),"Synthetic student message through UI");
 await click("Reintentar misma operación");
 await until(async()=>await evaluate(chatPanel+".querySelector('[aria-label=\"Historial de conversación\"]').innerText.includes('Synthetic student message through UI')&&"+chatPanel+".querySelector('textarea').value===''"),"same message recovered");
 const studentCookies=await call("Network.getCookies",{urls:[base]});
 const studentHeader=studentCookies.cookies.map(c=>c.name+"="+c.value).join("; ");
 assert.ok(studentHeader);
 const countMessages=async()=>{const r=await fetch(base+"/api/practice/exchange",{headers:{Cookie:studentHeader}});assert.equal(r.status,200);return (await r.json()).items.filter(x=>x.kind==="message");};
 assert.equal((await countMessages()).length,1);
 // One explicit activity selection from the existing capture panel. The stream
 // is a generated tone in isolated Chromium, never the physical microphone.
 const changeTask=async value=>evaluate("(()=>{const e=document.querySelector('#practice-task');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,"+JSON.stringify(value)+");e.dispatchEvent(new Event('change',{bubbles:true}));})()");
 await changeTask("language-question-v1");
 await until(async()=>await evaluate("document.querySelector('#practice-task').value==='language-question-v1'&&Array.from(document.querySelectorAll('#practice-evidence button')).some(b=>b.disabled&&b.textContent.includes('Grabar mi duda'))"),"question selection and renewed consent");
 await evaluate("(()=>{const p=document.querySelector('#practice-evidence');p.querySelectorAll('input[type=checkbox]').forEach(c=>{if(!c.checked)c.click()});Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{const ctx=new AudioContext();await ctx.resume();const tone=ctx.createOscillator(),gain=ctx.createGain(),dest=ctx.createMediaStreamDestination();tone.frequency.value=330;gain.gain.value=.1;tone.connect(gain).connect(dest);tone.start();window.__questionFixture={ctx,tone,stream:dest.stream};return dest.stream;}});return true;})()");
 await click("Grabar mi duda");await until(async()=>await evaluate("document.body.innerText.includes('Grabando')&&document.querySelector('#practice-task').disabled"),"actual isolated MediaRecorder active");await wait(1300);
 await evaluate("Array.from(document.querySelectorAll('#practice-evidence button')).find(b=>b.textContent.includes('Detener')).click()");
 await until(async()=>await evaluate("Boolean(document.querySelector('.pilot-draft audio')?.readyState>=1&&document.querySelector('#practice-task').disabled)"),"recorded question locally playable and task frozen");
 await evaluate("(async()=>{const f=window.__questionFixture;f.tone.stop();await f.ctx.close();return f.stream.getTracks().every(t=>t.readyState==='ended');})()");
 const questionLocalURL=await evaluate("document.querySelector('.pilot-draft audio').src");
 await evaluate("(()=>{const old=window.fetch;window.fetch=async function(input,init){const r=await old.call(this,input,init);if(new URL(typeof input==='string'?input:input.url,location.href).pathname==='/api/practice/upload'&&r.ok){const d=await r.clone().json();if(d.done&&d.sample){window.fetch=old;d.sample.task='john4-well-v1';return new Response(JSON.stringify(d),{status:r.status,headers:{'Content-Type':'application/json'}});}}return r;};})()");
 await click("Compartir con mi docente");await until(async()=>await evaluate("document.body.innerText.includes('No se recibió un comprobante coincidente')&&document.querySelector('.pilot-draft audio').src==="+JSON.stringify(questionLocalURL)),"wrong question task receipt preserves local recording");
 await click("Compartir con mi docente");await until(async()=>await evaluate("document.body.innerText.includes('Duda recibida y comprobada')&&!document.querySelector('.pilot-draft audio')"),"question durable receipt");
 const recordedQuestion=await evaluate("(async()=>{const r=await fetch('/api/practice/samples',{cache:'no-store'});return (await r.json()).samples.filter(x=>x.task==='language-question-v1');})()");assert.equal(recordedQuestion.length,1);assert.equal(recordedQuestion[0].planAgreementId,undefined);const questionReceipt=recordedQuestion[0];assert.ok(questionReceipt.sizeBytes>0);
 console.log("PASS_BROWSER_LANGUAGE_QUESTION_CAPTURE: explicit task, renewed consent, real MediaRecorder using isolated generated tone, local playback, wrong task receipt rejected, exact durable retry.");
 await call("Network.clearBrowserCookies");await navigate(base+"/expediente");assert.equal(await authAs("owner"),200);
 await navigate(base+"/expediente");await until(async()=>await evaluate("Boolean(document.querySelector('#d02-heading'))"),"owner workspace");
 await until(async()=>await evaluate("document.body.innerText.includes('Sin objetivo acordado publicado')"),"owner goal state");
 await until(async()=>await evaluate(chatSummary+".textContent.includes('1 sin leer')"),"teacher unread summary");
 await until(async()=>await evaluate("document.querySelector('#exchange-heading').closest('section').innerText.includes('Synthetic final word')&&document.querySelector('#exchange-heading').closest('section').innerText.includes('Synthetic corrected context')"),"teacher reads exact shared vocabulary");
 const teacherWord=await evaluate("(async()=>{const d=await(await fetch('/api/practice/exchange')).json();return d.items.filter(x=>x.kind==='word')})()");
 assert.deepEqual(teacherWord,wordReadback);
 assert.equal(await evaluate("document.querySelector('#exchange-word')===null"),true,"teacher has feedback form, not student word form");
 console.log("PASS_BROWSER_VOCABULARY_ROLE_READBACK: same shared word and context recovered by assigned teacher; no automatic selection or teacher vocabulary-list authoring claimed.");
 const questionSelector='article[data-abdf-sample="'+questionReceipt.id+'"]';
 await until(async()=>await evaluate("Boolean(document.querySelector("+JSON.stringify(questionSelector)+")?.innerText.includes('Duda lingüística'))"),"teacher sees distinct recorded question");
 const teacherQuestionRead=await evaluate("(async()=>{const a=document.querySelector("+JSON.stringify(questionSelector)+").querySelector('audio');const r=await fetch(a.src,{cache:'no-store'});if(!r.ok)throw Error('audio '+r.status);const b=await r.arrayBuffer(),h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');return {hash:h,size:b.byteLength}})()");assert.deepEqual(teacherQuestionRead,{hash:questionReceipt.sha256,size:questionReceipt.sizeBytes});
 await until(async()=>await evaluate("Boolean(document.querySelector('#exchange-sample')&&!document.querySelector('#exchange-sample').disabled&&Array.from(document.querySelector('#exchange-sample').options).some(o=>o.value==="+JSON.stringify(questionReceipt.id)+"&&o.textContent.includes('Duda lingüística')))"),"question linked in teacher response selector");
 await evaluate("(()=>{const e=document.querySelector('#exchange-sample');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,"+JSON.stringify(questionReceipt.id)+");e.dispatchEvent(new Event('change',{bubbles:true}));})()");
 await editWord("exchange-observation","Synthetic reviewed question answer");await editWord("exchange-next","Synthetic next example");await evaluate("document.querySelector('[name=exchangeShare]').click()");await click("Publicar devolución");
 await until(async()=>await evaluate("document.body.innerText.includes('Devolución publicada y recuperada')&&document.body.innerText.includes('Synthetic reviewed question answer')"),"teacher response published");
 const questionResponse=await fetch(base+"/api/practice/exchange",{headers:{Cookie:studentHeader}});assert.equal(questionResponse.status,200);const questionAnswers=(await questionResponse.json()).items.filter(x=>x.kind==="feedback"&&x.sampleId===questionReceipt.id);assert.equal(questionAnswers.length,1);assert.equal(questionAnswers[0].observation,"Synthetic reviewed question answer");
 console.log("PASS_BROWSER_LANGUAGE_QUESTION_TEACHER: exact assigned original recovered, question-specific label and linked explicit teacher response, learner API readback.");
 // Before any approved goal, the teacher can register the question original and
 // review a written interaction; neither action may become a measurement.
 await until(async()=>await evaluate("Boolean(document.querySelector('#d02-practice-source')&&document.querySelector('#interaction-corpus')&&!document.querySelector('#d02-practice-source select')?.disabled)"),"private corpus available without goal");
 await evaluate("document.querySelector('#d02-practice-source summary').click()");
 const questionSourceSelect="document.querySelector('#d02-practice-source select')";
 await until(async()=>await evaluate("Array.from("+questionSourceSelect+".options).some(o=>o.value==="+JSON.stringify(questionReceipt.id)+")"),"question candidate for private intake");
 await evaluate("(()=>{const el="+questionSourceSelect+";Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,"+JSON.stringify(questionReceipt.id)+");el.dispatchEvent(new Event('change',{bubbles:true}));})()");
 await evaluate("(()=>{const el=document.querySelector('#d02-practice-source textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'Synthetic original reviewed; occurrence date unknown');el.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#d02-practice-source [name=reviewedSession]').click();})()");
 await click("Acreditar original de práctica");
 await until(async()=>await evaluate("document.body.innerText.includes('Registro privado recuperado')&&document.querySelector('#d02-practice-source').innerText.includes('No hay prácticas nuevas')"),"question source persisted before goal");
 const registeredQuestion=await evaluate("(async()=>{const r=await fetch('/api/d02',{cache:'no-store'});const d=await r.json();return {goal:d.state.goal,source:d.state.sources.find(x=>x.id==="+JSON.stringify(questionReceipt.id)+"),observations:d.state.observations.length,runs:d.state.runs.length};})()");
 assert.equal(registeredQuestion.goal,null);assert.equal(registeredQuestion.source.task,"language-question-v1");assert.equal(registeredQuestion.source.sha256,questionReceipt.sha256);assert.equal(registeredQuestion.source.recordedDate,null);assert.equal(registeredQuestion.observations,0);assert.equal(registeredQuestion.runs,0);
 await evaluate("document.querySelector('#interaction-corpus summary').click()");
 const candidate=await evaluate("(async()=>{const r=await fetch('/api/d02',{cache:'no-store'});const d=await r.json();return d.state.interactionCorpus.rows.find(c=>c.field==='text'&&c.text==='Synthetic student message through UI');})()");
 assert.ok(candidate);assert.equal(candidate.status,"pending");
 const candidateKey=JSON.stringify([candidate.sourceId,candidate.field]);
 const changeCorpus=async(id,value)=>evaluate("(()=>{const e=document.getElementById("+JSON.stringify(id)+");Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,"+JSON.stringify(value)+");e.dispatchEvent(new Event(e instanceof HTMLSelectElement?'change':'input',{bubbles:true}));})()");
 await changeCorpus("interaction-source",candidateKey);
 await until(async()=>await evaluate("document.querySelector('#interaction-original')?.value==='Synthetic student message through UI'"),"exact interaction original");
 await changeCorpus("interaction-disposition","production");await changeCorpus("interaction-reason","Synthetic teacher confirms this written fragment");
 await evaluate("(()=>{const e=document.querySelector('#interaction-original');e.setSelectionRange(10,25);return true;})()");
 await click("Usar fragmento seleccionado");assert.equal(await evaluate("document.querySelector('#interaction-excerpt').textContent"),candidate.text.slice(10,25));
 await evaluate("document.querySelector('#interaction-confirm').click()");await changeCorpus("interaction-reason","Synthetic teacher confirms revised attribution");
 assert.equal(await evaluate("document.querySelector('#interaction-confirm').checked"),false);
 await evaluate("document.querySelector('#interaction-confirm').click()");
 // Persisted mutation succeeds but the reply is altered: the client must retain the exact draft.
 await evaluate("(()=>{const old=window.fetch;window.fetch=async function(input,init){const r=await old.call(this,input,init);if(new URL(typeof input==='string'?input:input.url,location.href).pathname==='/api/d02'&&init?.method==='POST'&&r.ok){const d=await r.clone().json();if(d.event?.request?.kind==='interaction-review'){window.fetch=old;d.event.request.end=1;return new Response(JSON.stringify(d),{status:r.status,headers:{'Content-Type':'application/json'}});}}return r;};})()");
 await click("Guardar revisión de interacción");
 await until(async()=>await evaluate("document.body.innerText.includes('Comprobante de interacción no coincidente')&&document.querySelector('#interaction-reason').value==='Synthetic teacher confirms revised attribution'"),"altered interaction receipt preserves draft");
 await click("Reintentar registro");
 await until(async()=>await evaluate("document.body.innerText.includes('Registro privado recuperado')&&document.querySelector('#interaction-corpus').innerText.includes('1 fragmentos atribuidos')"),"exact interaction review recovered");
 const corpusCut=await evaluate("(async()=>{const d=await(await fetch('/api/d02')).json();return {accepted:d.state.interactionCorpus.accepted,history:d.state.interactionCorpus.history,observations:d.state.observations,runs:d.state.runs,goal:d.state.goal};})()");
 assert.equal(corpusCut.accepted.length,1);assert.equal(corpusCut.accepted[0].text,candidate.text.slice(10,25));assert.equal(corpusCut.accepted[0].modality,"written");assert.equal(corpusCut.history.length,1);assert.equal(corpusCut.goal,null);assert.deepEqual(corpusCut.observations,[]);assert.deepEqual(corpusCut.runs,[]);
 await click("Actualizar evaluación");
 await until(async()=>await evaluate("document.querySelector('#interaction-corpus').innerText.includes('1 fragmentos atribuidos')"),"exact corpus survives refresh");
 console.log("PASS_BROWSER_INTERACTION_CORPUS: assigned teacher accredits audio question before goals, reviews exact written fragment, altered receipt preserves draft, idempotent private recovery and no automatic observation or score; synthetic only.");
 const inventoryCut=await evaluate("(async()=> (await(await fetch('/api/d02')).json()).state.corpusInventory)()");assert.equal(inventoryCut.counts.practiceReceipts,1);const qrow=inventoryCut.undated.find(x=>x.sourceId===questionReceipt.id);assert.equal(qrow.status,"original");assert.equal(qrow.kind,"audio-question");assert.equal(qrow.occurredDate,null);assert.equal(qrow.ingestedAt,questionReceipt.createdAt);
 await evaluate("document.querySelector('#corpus-inventory summary').click();Array.from(document.querySelectorAll('#corpus-inventory summary')).find(s=>s.textContent.includes('Fecha de ocurrencia no acreditada')).click()");
 assert.ok(await evaluate("Array.from(document.querySelectorAll('#corpus-inventory article[data-corpus-kind=audio-question]')).some(x=>x.innerText.includes('Ocurrencia: No acreditada')&&x.innerText.includes('Ingreso (recibo de audio)'))"));
 await fit("desktop private corpus inventory");await evaluate("document.querySelector('#corpus-inventory summary').click()");
 console.log("PASS_BROWSER_CORPUS_INVENTORY: same private intake receipt, explicit unknown occurrence vs confirmed ingestion and linked written fields; no invented temporal order or score.");
 await evaluate("document.querySelector('#interaction-corpus summary').click()");
 await evaluate("document.querySelector('#d02-practice-source summary').click()");

 await until(async()=>await evaluate("!document.querySelector('#vocab-term').disabled"),"teacher vocabulary list writable");
 await evaluate("(()=>{const el=document.querySelector('#vocab-source');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,"+JSON.stringify(wordReadback[0].id)+");el.dispatchEvent(new Event('change',{bubbles:true}));})()");
 await editWord("vocab-term","pozo");await editWord("vocab-note","Synthetic expression context");
 await evaluate("document.querySelector('[name=vocabShare]').click()");await editWord("vocab-note","Synthetic reviewed expression context");assert.equal(await evaluate("document.querySelector('[name=vocabShare]').checked"),false);
 await evaluate("document.querySelector('[name=vocabShare]').click()");
 await corruptExchangeReceipt("vocabulary-entry","sourceWordId","fixture_wrong_origin");await click("Añadir a vocabulario");
 await until(async()=>await evaluate("document.body.innerText.includes('No se recibió un comprobante coincidente')&&document.querySelector('#vocab-term').value==='pozo'"),"wrong vocabulary-list receipt preserves draft");
 await click("Reintentar alta de vocabulario");await until(async()=>await evaluate("document.body.innerText.includes('Vocabulario publicado y recuperado.')&&document.querySelector('#vocab-term').value===''"),"vocabulary-list exact retry");
 const vocabResponse=await fetch(base+"/api/practice/exchange",{headers:{Cookie:studentHeader}});assert.equal(vocabResponse.status,200);const vocabEntries=(await vocabResponse.json()).items.filter(x=>x.kind==="vocabulary-entry");assert.equal(vocabEntries.length,1);assert.equal(vocabEntries[0].term,"pozo");assert.equal(vocabEntries[0].sourceWordId,wordReadback[0].id);assert.equal(vocabEntries[0].author,"owner");
 console.log("PASS_BROWSER_VOCABULARY_LIST: actual teacher form, edited confirmation, corrupted receipt retry and exact learner readback; synthetic only.");

 // New message arrives from the still valid isolated student session while chat is closed.
 const second=await fetch(base+"/api/practice/exchange",{method:"POST",headers:{Cookie:studentHeader,Origin:base,"Content-Type":"application/json"},body:JSON.stringify({kind:"message",requestId:crypto.randomUUID(),text:"Synthetic second student message",share:true})});
 assert.equal(second.status,200);
 await evaluate("window.dispatchEvent(new Event('focus'))");
 await until(async()=>await evaluate(chatSummary+".textContent.includes('2 sin leer')"),"collapsed unread refresh on focus");
 await evaluate(chatSummary+".click()");
 await until(async()=>await evaluate(chatPanel+".innerText.includes('Synthetic second student message')"),"both messages visible");
 await editMessage("Synthetic teacher draft");
 await evaluate("(()=>{const prior=window.fetch;window.fetch=function(input,init){if(new URL(typeof input==='string'?input:input.url,location.href).pathname==='/api/practice/exchange'&&(!init?.method||init.method==='GET')){window.fetch=prior;return Promise.resolve(new Response(JSON.stringify({error:'Synthetic inbox unavailable'}),{status:503,headers:{'Content-Type':'application/json'}}));}return prior.call(this,input,init);};return true;})()");
 await click("Actualizar conversación");
 await until(async()=>await evaluate(chatPanel+".innerText.includes('No se pudo confirmar el historial')"),"failed read is not empty conversation");
 assert.equal(await evaluate(chatPanel+".innerText.includes('No hay mensajes todavía.')"),false);
 assert.equal(await evaluate(chatPanel+".querySelector('textarea').value"),"Synthetic teacher draft");
 assert.equal(await evaluate("Array.from("+chatPanel+".querySelectorAll('button')).find(b=>b.textContent.trim()==='Enviar al estudiante').disabled"),true);
 await click("Actualizar conversación");
 await until(async()=>await evaluate(chatPanel+".innerText.includes('Synthetic second student message')&&"+chatPanel+".querySelector('textarea').value==='Synthetic teacher draft'&&!"+chatPanel+".querySelector('textarea').disabled"),"recover inbox and preserve draft");
 await click("Marcar 2 mensajes recibidos como leídos");
 await until(async()=>await evaluate("!"+chatSummary+".textContent.includes('sin leer')&&"+chatPanel+".querySelector('[aria-label=\"Historial de conversación\"]').innerText.split('Leído').length===3"),"explicit read receipts");
 await corruptExchangeReceipt("message","sender","student");
 await click("Enviar al estudiante");
 await until(async()=>await evaluate(chatPanel+".innerText.includes('No se recibió un comprobante coincidente')&&"+chatPanel+".querySelector('textarea').value==='Synthetic teacher draft'"),"wrong sender preserves teacher draft");
 await click("Reintentar misma operación");
 await until(async()=>await evaluate(chatPanel+".querySelector('[aria-label=\"Historial de conversación\"]').innerText.includes('Synthetic teacher draft')&&"+chatPanel+".querySelector('textarea').value===''"),"teacher reply from UI");
 const inbox=await fetch(base+"/api/practice/exchange",{headers:{Cookie:studentHeader}});assert.equal(inbox.status,200);
 const inboxItems=(await inbox.json()).items;assert.equal(inboxItems.filter(x=>x.kind==="message").length,3);assert.equal(inboxItems.filter(x=>x.kind==="read-receipt"&&x.reader==="owner").length,1);
 console.log("PASS_BROWSER_PRIVATE_INBOX: actual student/teacher message forms, committed response loss and exact retry, unread refresh while closed, 503 distinct from empty, preserved draft, explicit read receipt and reply read-back.");
 assert.equal(await evaluate("document.querySelectorAll('main h1').length"),1);
 await evaluate("Array.from(document.querySelectorAll('summary')).find(e=>e.textContent.includes('Registrar propuesta docente')).click()");
 await click("Preparar marco inicial de español oral");
 assert.equal(await evaluate("document.querySelectorAll('[id^=goal-][id$=-original]').length"),5);
 assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Registrar propuesta')?.disabled"),true);
 await viewport(390,844);await fit("five-dimension owner form mobile");await viewport(1440,900);
 const proposal=await evaluate("(async()=>{const h={'Content-Type':'application/json'},body={kind:'proposal',requestId:crypto.randomUUID(),baseId:null,derivedFrom:null,workflow:'reviewed-v1',confirm:true,content:{targetLanguage:'Español',supportLanguage:'Inglés',objectives:[{original:'Synthetic narrative objective',task:'Comparable oral task',behavior:'Observable relation',context:'Synthetic independent narration',evidence:'Reviewed audio',comparison:'Same task and assistance',criterion:'Recognize a causal relation',provenance:{dimension:'narrative',sourceKind:'teacher-documented',reference:'Synthetic documented source',date:null,priority:'primary'}}]}};const p=await fetch('/api/goals',{method:'POST',headers:h,body:JSON.stringify(body)});if(!p.ok)return {status:p.status};const d=await p.json();const r=await fetch('/api/goals',{method:'POST',headers:h,body:JSON.stringify({kind:'review',requestId:crypto.randomUUID(),proposalId:d.event.id,note:'Synthetic reviewed provenance',confirm:true})});return {status:r.status};})()");
 assert.equal(proposal.status,200);
 await navigate(base+"/expediente");await until(async()=>await evaluate("document.body.innerText.includes('Revisada · en deliberación')"),"reviewed provenance rendered");
 assert.ok(await evaluate("document.body.innerText.includes('Synthetic documented source')"));await fit("teacher desktop");
 await evaluate("Array.from(document.querySelectorAll('summary')).find(s=>s.textContent.includes('Registrar propuesta docente')).click()");
 await evaluate("(()=>{const e=document.querySelector('#goal-0-original');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'Synthetic unsaved teacher draft');e.dispatchEvent(new Event('input',{bubbles:true}));})()");
 await until(async()=>await evaluate("Array.from(document.querySelectorAll('button')).filter(b=>['Preparar marco inicial de español oral','Revisar como nueva propuesta'].includes(b.textContent.trim())).every(b=>b.disabled)"),"all proposal templates protect active draft");
 assert.equal(await evaluate("document.querySelector('#goal-0-original').value"),"Synthetic unsaved teacher draft");
 await click("Descartar borrador local");
 await click("Revisar como nueva propuesta");
 await until(async()=>await evaluate("document.querySelector('#goal-0-original').value==='Synthetic narrative objective'"),"explicit replacement of discarded draft");
 await click("Descartar borrador local");
 console.log("PASS_BROWSER_PROPOSAL_DRAFT_PROTECTION: both existing teacher copy paths refuse to replace a draft until explicit local discard; published records unchanged.");
 const {formalM4a}=await import("./fixtures/history-media.mjs");
 const nativeParts=[formalM4a(),Buffer.concat([formalM4a(),Buffer.from([0,0,0,8,102,114,101,101])])];
 const names=["Synthetic native first","Synthetic native second"];
 await evaluate("Array.from(document.querySelectorAll('summary')).find(s=>s.textContent.trim()==='Incorporar sesión formal').click()");
 const historyForm="document.querySelector('#history-title').closest('form')";
 await evaluate("(()=>{const f="+historyForm+";const input=f.querySelector('#history-title');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Synthetic native historical session');input.dispatchEvent(new Event('input',{bubbles:true}));const a=f.querySelector('#history-auth');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(a,'Synthetic authorized recordings');a.dispatchEvent(new Event('input',{bubbles:true}));Array.from(f.querySelectorAll('input[type=checkbox]')).forEach(c=>c.click());return true;})()");
 for(let i=0;i<2;i++){
  const id="#history-original-"+(i+1),encoded=nativeParts[i].toString("base64");
  await until(async()=>await evaluate("Boolean(document.querySelector("+JSON.stringify(id)+")&&!document.querySelector("+JSON.stringify(id)+").disabled)"),"original input enabled");
  await evaluate("(()=>{const bytes=Uint8Array.from(atob("+JSON.stringify(encoded)+"),c=>c.charCodeAt(0));const f=new File([bytes],"+JSON.stringify(names[i])+",{type:''});const transfer=new DataTransfer();transfer.items.add(f);const input=document.querySelector("+JSON.stringify(id)+");input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));return true;})()");
  await until(async()=>await evaluate("(()=>{const el=document.querySelector("+JSON.stringify(id)+");const a=el.parentElement.querySelector('audio');return a?.readyState>=1&&!el.disabled;})()"),"native original local playback metadata");
 }
 const confirmHistory=async()=>evaluate("(()=>{for(const id of ['history-recording','history-storage']){const c=document.getElementById(id);if(c.disabled)throw Error('authorization unavailable');if(!c.checked)c.click();}return true;})()");
 const historyApproved=async()=>evaluate("['history-recording','history-storage'].every(id=>document.getElementById(id).checked)");
 const historyDisabled=async()=>evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Registrar sesión con originales').disabled");
 const editHistory=async(id,value)=>evaluate("(()=>{const f=document.getElementById("+JSON.stringify(id)+");Object.getOwnPropertyDescriptor(Object.getPrototypeOf(f),'value').set.call(f,"+JSON.stringify(value)+");f.dispatchEvent(new Event('input',{bubbles:true}));return true;})()");
 assert.equal(await historyApproved(),false);assert.equal(await historyDisabled(),true);
 await confirmHistory();assert.equal(await historyApproved(),true);
 await editHistory("history-auth","Synthetic revised permission");
 assert.equal(await historyApproved(),false);assert.equal(await historyDisabled(),true);
 await confirmHistory();await editHistory("history-date","2026-11-01");
 assert.equal(await historyApproved(),false);assert.equal(await historyDisabled(),true);
 await confirmHistory();await editHistory("history-title","Synthetic revised historical session");
 assert.equal(await historyApproved(),false);assert.equal(await historyDisabled(),true);
 await confirmHistory();await editHistory("history-sequence","1");
 // A same-value update need not fire React onChange; use a different number.
 await editHistory("history-sequence","7");
 assert.equal(await historyApproved(),false);assert.equal(await historyDisabled(),true);
 await editHistory("history-sequence","1");
 await confirmHistory();
 // Replace the second selection with an invalid file: first stays, second is cleared.
 await evaluate("(()=>{const input=document.querySelector('#history-original-2');const tr=new DataTransfer();tr.items.add(new File(['not an audio file'],'synthetic-invalid.txt'));input.files=tr.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()");
 await until(async()=>await evaluate("document.body.innerText.includes('Vuelve a seleccionar segunda parte original')&&!document.querySelector('#history-original-2').parentElement.querySelector('audio')"),"invalid replacement clears only affected slot");
 assert.equal(await evaluate("Boolean(document.querySelector('#history-original-1').parentElement.querySelector('audio'))"),true);
 assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Registrar sesión con originales').disabled"),true);
 await evaluate("(()=>{const bytes=Uint8Array.from(atob("+JSON.stringify(nativeParts[1].toString("base64"))+"),c=>c.charCodeAt(0));const tr=new DataTransfer();tr.items.add(new File([bytes],"+JSON.stringify(names[1])+",{type:''}));const input=document.querySelector('#history-original-2');input.files=tr.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()");
 await until(async()=>await evaluate("document.querySelector('#history-original-2').parentElement.querySelector('audio')?.readyState>=1"),"second original explicitly restored");
 assert.equal(await historyApproved(),false);assert.equal(await historyDisabled(),true);
 await confirmHistory();
 console.log("PASS_BROWSER_HISTORY_AUTHORIZATION_SCOPE: edits to authorization, date, title, sequence and original replacement invalidate both confirmations; no manifest eligible until explicit renewed approval.");
 console.log("PASS_BROWSER_HISTORY_SELECTION: invalid replacement cannot silently submit previous file; unaffected first original retained.");
 await click("Registrar sesión con originales");
 await until(async()=>await evaluate("document.body.innerText.includes('Sesión histórica recibida y comprobada.')&&document.querySelectorAll('.pilot-history-session audio').length===2"),"multipart original register and both players");
 const nativeSession=await evaluate("(async()=>{const r=await fetch('/api/history',{cache:'no-store'});const d=await r.json();return d.sessions[0]})()");
 assert.deepEqual(nativeSession.assets.map(a=>a.sha256),nativeParts.map(sha));assert.deepEqual(nativeSession.assets.map(a=>a.name),names);assert.deepEqual(nativeSession.proof,{method:"original-preserved"});
 await checkGlyphs(["objetivo","expediente","publicar","mensajes","vocabulario"]);
 console.log("PASS_BROWSER_BRAND_GLYPHS: existing own SVGs rendered as inherited-color masks on learner/teacher controls, asset requests valid, accessible labels unchanged and mobile/desktop fit; no final Astra acceptance.");
 console.log("PASS_BROWSER_NATIVE_HISTORY: actual extensionless audio File selection, browser metadata, two original receipts and separate players without fabricated MP3 equivalence.");
 // Exercise both formats through the existing historical-import UI and the
 // persisted, authenticated media player, not just the local metadata probe.
 const {formalPart1}=await import("./fixtures/history-media.mjs");
 const mp3= formalPart1(),mp3Name="Synthetic native MP3";
 await evaluate("(()=>{const f="+historyForm+";const boxes=f.querySelectorAll('input[type=checkbox]');boxes[0].click();const n=f.querySelector('#history-sequence');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(n,'2');n.dispatchEvent(new Event('input',{bubbles:true}));const title=f.querySelector('#history-title');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(title,'Synthetic MP3 historical session');title.dispatchEvent(new Event('input',{bubbles:true}));const auth=f.querySelector('#history-auth');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(auth,'Synthetic authorized MP3');auth.dispatchEvent(new Event('input',{bubbles:true}));boxes[1].click();boxes[2].click();return true;})()");
 await until(async()=>await evaluate("Boolean(document.querySelector('#history-original-1')&&!document.querySelector('#history-original-2')&&!document.querySelector('#history-original-1').disabled)"),"single MP3 import ready");
 await evaluate("(()=>{const bytes=Uint8Array.from(atob("+JSON.stringify(mp3.toString("base64"))+"),c=>c.charCodeAt(0));const tr=new DataTransfer();tr.items.add(new File([bytes],"+JSON.stringify(mp3Name)+",{type:''}));const input=document.querySelector('#history-original-1');input.files=tr.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()");
 await until(async()=>await evaluate("document.querySelector('#history-original-1').parentElement.querySelector('audio')?.readyState>=1"),"extensionless MP3 metadata");
 assert.equal(await historyApproved(),false);await confirmHistory();
 await click("Registrar sesión con originales");
 await until(async()=>await evaluate("document.body.innerText.includes('Sesión histórica recibida y comprobada.')&&document.querySelectorAll('.pilot-history-session').length===2"),"MP3 session persisted");
 const persistedMP3=await evaluate("(async()=>{const r=await fetch('/api/history',{cache:'no-store'});if(!r.ok)throw Error('history '+r.status);return (await r.json()).sessions.find(s=>s.sequence===2)})()");
 assert.equal(persistedMP3.assets.length,1);assert.equal(persistedMP3.assets[0].sha256,sha(mp3));assert.equal(persistedMP3.assets[0].mimeType,"audio/mpeg");assert.equal(persistedMP3.assets[0].name,mp3Name);
 const historicalIndex=await evaluate("(async()=> (await(await fetch('/api/d02')).json()).state.corpusInventory)()");const historicalIndexRows=[...historicalIndex.known,...historicalIndex.undated];assert.equal(historicalIndex.counts.formalSessions,2);assert.equal(historicalIndex.counts.formalOriginals,3);assert.equal(historicalIndex.counts.derivatives,0);const firstSessionRows=historicalIndexRows.filter(x=>x.sessionId===nativeSession.id);assert.deepEqual(firstSessionRows.map(x=>x.sourceId),nativeSession.assets.map(x=>x.id));assert.ok(firstSessionRows.every(x=>x.occurredDate===nativeSession.recordedAt&&x.ingestedAt===nativeSession.createdAt));
 console.log("PASS_BROWSER_CORPUS_HISTORICAL_ORDER: real imported multipart fixture remains one session, ordered originals, exact occurrence and manifest intake.");
 const verifyHistoricalPlayback=async(asset)=>{
  const route="/api/history/audio/"+encodeURIComponent(asset.id);
  const player="Array.from(document.querySelectorAll('.pilot-history-session audio')).find(a=>new URL(a.src).pathname==="+JSON.stringify(route)+")";
  await until(async()=>await evaluate("Boolean("+player+")"),"persisted historical player "+asset.mimeType);
  const decoded=await evaluate("(async()=>{const a="+player+";const r=await fetch(a.src,{cache:'no-store'});if(!r.ok)throw Error('media '+r.status);const bytes=await r.arrayBuffer();const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');const ctx=new AudioContext();try{const pcm=await ctx.decodeAudioData(bytes);const signal=pcm.getChannelData(0).some(v=>Math.abs(v)>0.001);return {digest,length:pcm.length,channels:pcm.numberOfChannels,signal};}finally{await ctx.close();}})()");
  assert.equal(decoded.digest,asset.sha256);assert.ok(decoded.length>0&&decoded.channels>0&&decoded.signal,"decoded synthetic non-silent audio "+asset.mimeType);
  await evaluate("(()=>{const a="+player+";a.muted=true;a.preload='metadata';a.load();return true;})()");
  const md=await until(async()=>await evaluate("(()=>{const a="+player+";return a&&a.readyState>=1&&!a.error&&Number.isFinite(a.duration)&&a.duration>0?{duration:a.duration,controls:a.controls}:null;})()"),"confirmed media duration "+asset.mimeType);
  assert.equal(md.controls,true);assert.ok(Math.abs(md.duration*1000-asset.durationMs)<=Math.max(150,asset.durationMs*.05),"recorded duration and native metadata differ: "+JSON.stringify({mime:asset.mimeType,server:asset.durationMs,browser:md.duration*1000}));
  const jump=md.duration*.35;
  await evaluate("(()=>{const a="+player+";a.pause();a.currentTime="+jump+";return true;})()");
  await until(async()=>await evaluate("(()=>{const a="+player+";return !a.seeking&&!a.error&&Math.abs(a.currentTime-"+jump+")<.09;})()"),"accurate paused seek "+asset.mimeType);
  await evaluate("(async()=>{const a="+player+";await a.play();return true;})()");
  await until(async()=>await evaluate("(()=>{const a="+player+";return a&&!a.error&&a.currentTime>"+(jump+.015)+";})()"),"actual playback after seek "+asset.mimeType);
  const paused=await evaluate("(()=>{const a="+player+";a.pause();return {time:a.currentTime,paused:a.paused};})()");assert.equal(paused.paused,true);
  await wait(160);assert.ok(Math.abs(await evaluate("("+player+").currentTime")-paused.time)<.05,"pause holds position");
  await evaluate("(()=>{const a="+player+";a.currentTime=0;return true;})()");
  await until(async()=>await evaluate("(()=>{const a="+player+";return a.paused&&!a.seeking&&a.currentTime<.05;})()"),"rewind "+asset.mimeType);
 };
 const historicalFormats=[nativeSession.assets[0],persistedMP3.assets[0]];
 for(const asset of historicalFormats)await verifyHistoricalPlayback(asset);
 console.log("PASS_BROWSER_HISTORY_DECODE_OWNER: M4A and MP3 imported through existing forms, exact persisted bytes, non-silent decoded PCM and real media playback; synthetic originals only.");
 // An actual blocked media fetch must show its own failure; do not mark a
 // missing source as playable or touch the other original.
 // Use the never-played second original: the media buffer of the first original
 // can satisfy load() locally even when network requests are blocked.
 const retryAsset=nativeSession.assets[1];
 const retryRoute="/api/history/audio/"+encodeURIComponent(retryAsset.id);
 const retryPlayer="Array.from(document.querySelectorAll('.pilot-history-session audio')).find(a=>new URL(a.src).pathname==="+JSON.stringify(retryRoute)+")";
 assert.ok(await evaluate("(()=>{const a="+retryPlayer+";return a&&a.preload==='none'&&a.readyState===0;})()"),"unplayed original for transport failure");
 await call("Network.setCacheDisabled",{cacheDisabled:true});
 await call("Network.setBlockedURLs",{urls:[base+retryRoute+"*"]});
 try{
  await evaluate("(()=>{const a="+retryPlayer+";a.muted=true;a.preload='metadata';a.load();void a.play().catch(()=>{});return true;})()");
  await until(async()=>await evaluate("(()=>{const a="+retryPlayer+";return Boolean(a&&a.error&&a.closest('.pilot-history-playback').querySelector('[role=alert]'));})()"),"visible original playback failure");
 }finally{await call("Network.setBlockedURLs",{urls:[]});}
 await click("Reintentar reproducción");
 await until(async()=>await evaluate("(()=>{const a="+retryPlayer+";return a.readyState>=1&&!a.error&&!a.closest('.pilot-history-playback').querySelector('[role=alert]');})()"),"same original retry recovered");
 await verifyHistoricalPlayback(retryAsset);
 await call("Network.setCacheDisabled",{cacheDisabled:false});
 console.log("PASS_BROWSER_HISTORY_PLAYER_RETRY: blocked original media fetch, visible failure and same-source metadata retry; native controls preserved.");

 // Historical feedback has two independent confirmations: evidence reviewed
 // and exact text approved for sharing. Test actual controls on a synthetic original.
 const historicalAsset=historicalFormats[0],fragmentEnd=Math.min(250,historicalAsset.durationMs);
 assert.ok(Number.isSafeInteger(fragmentEnd)&&fragmentEnd>1);
 const historicalFeedbackForm="document.querySelector('#exchange-observation').form";
 const historyReviewed="document.querySelector('#exchange-reviewed')";
 const historyShare=historicalFeedbackForm+".elements.namedItem('exchangeShare')";
 const historyPublish=historicalFeedbackForm+".querySelector('button.button-primary')";
 const editHistorical=async(id,value)=>evaluate("(()=>{const el=document.getElementById("+JSON.stringify(id)+");Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,"+JSON.stringify(value)+");el.dispatchEvent(new Event(el instanceof HTMLSelectElement?'change':'input',{bubbles:true}));return true;})()");
 await until(async()=>await evaluate("Boolean(document.querySelector('#exchange-sample')&&!document.querySelector('#exchange-sample').disabled&&Array.from(document.querySelector('#exchange-sample').options).some(o=>o.value==="+JSON.stringify(historicalAsset.id)+"))"),"historical original available to feedback form");
 await editHistorical("exchange-sample",historicalAsset.id);
 await until(async()=>await evaluate("Boolean("+historyReviewed+")"),"historical evidence review controls");
 await editHistorical("exchange-start","0");await editHistorical("exchange-end",String(fragmentEnd/1000));await editHistorical("exchange-speaker","student");
 await editHistorical("exchange-observation","Synthetic initial historical observation");
 await editHistorical("exchange-next","Synthetic follow-up: obtain more evidence");
 await evaluate(historyReviewed+".click()");await evaluate(historyShare+".click()");
 await until(async()=>await evaluate(historyReviewed+".checked&&"+historyShare+".checked&&!"+historyPublish+".disabled"),"both historical attestations initially confirmed");
 await editHistorical("exchange-observation","Synthetic revised historical observation");
 await until(async()=>await evaluate("!"+historyReviewed+".checked&&!"+historyShare+".checked&&"+historyPublish+".disabled"),"edited comment invalidates evidence review and sharing");
 await evaluate(historyShare+".click()");
 assert.equal(await evaluate(historyPublish+".disabled"),true,"sharing alone cannot authorize revised historical observation");
 await evaluate(historyReviewed+".click()");await evaluate(historyShare+".click()");
 await until(async()=>await evaluate(historyReviewed+".checked&&"+historyShare+".checked"),"new exact review and sharing");
 await editHistorical("exchange-speaker","unknown");
 await until(async()=>await evaluate("!"+historyReviewed+".checked&&!"+historyShare+".checked&&document.querySelector('#exchange-action').disabled&&document.querySelector('#exchange-action').value==='more-evidence'"),"unresolved speaker invalidates review and only allows more evidence");
 await editHistorical("exchange-end",String(Math.floor(fragmentEnd/2)/1000));
 await evaluate(historyReviewed+".click()");await evaluate(historyShare+".click()");
 await until(async()=>await evaluate("!"+historyPublish+".disabled"),"fresh review for final source interval");
 await corruptExchangeReceipt("history-feedback","history.sha256","0".repeat(64));
 await click("Publicar devolución");
 await until(async()=>await evaluate("document.body.innerText.includes('No se recibió un comprobante coincidente')&&document.querySelector('#exchange-observation').value==='Synthetic revised historical observation'"),"wrong historical source receipt preserves draft");
 await click("Reintentar misma publicación");
 await until(async()=>await evaluate("document.body.innerText.includes('Devolución publicada y recuperada.')&&document.querySelector('#exchange-observation').value===''"),"historical feedback confirmed");
 console.log("PASS_BROWSER_EXCHANGE_RECEIPT_SCOPE: altered vocabulary context, message sender and original SHA refused; exact retry recovers each single record.");
 const historicalFeedback=await evaluate("(async()=>{const r=await fetch('/api/practice/exchange',{cache:'no-store'});if(!r.ok)throw Error('exchange '+r.status);return (await r.json()).items.filter(x=>x.kind==='history-feedback'&&x.sampleId==="+JSON.stringify(historicalAsset.id)+")})()");
 assert.equal(historicalFeedback.length,1);
 assert.deepEqual(historicalFeedback[0].history,{sessionId:nativeSession.id,sequence:nativeSession.sequence,sha256:historicalAsset.sha256,startMs:0,endMs:Math.floor(fragmentEnd/2),speaker:"unknown",attribution:"unresolved"});
 assert.equal(historicalFeedback[0].reviewed,true);
 assert.equal(historicalFeedback[0].observation,"Synthetic revised historical observation");
 assert.equal(historicalFeedback[0].nextStep,"Synthetic follow-up: obtain more evidence");
 assert.equal(historicalFeedback[0].action,"more-evidence");
 console.log("PASS_BROWSER_HISTORICAL_FEEDBACK_REATTEST: revised comment, speaker and interval require a new exact evidence review and sharing; unresolved speaker permits more evidence only; synthetic original.");


 await click("Ver como estudiante");await click("Consultar vista");
 await until(async()=>await evaluate("document.body.innerText.includes('Solo consulta · Comprobante')&&Boolean(document.querySelector('#goals-heading'))"),"read-only student preview");
 assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Grabar mi relato'))?.disabled"),true);
 assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Registrar mi acuerdo')?.disabled"),true);
 assert.equal(await evaluate("Array.from(document.querySelectorAll('.pilot-panel input[type=file]')).every(e=>e.disabled)"),true);
 await viewport(390,844);await fit("read-only preview mobile");
 await click("Volver al expediente");await until(async()=>await evaluate("Boolean(document.querySelector('.pilot-section-nav'))"),"return to teacher");
 // Actual student agreement followed by publication from the already authenticated
 // isolated teacher, while the student's editor remains open.
 const tc=await call("Network.getCookies",{urls:[base]});
 const teacherGoalHeaders={Cookie:tc.cookies.map(c=>c.name+"="+c.value).join("; "),Origin:base,"Content-Type":"application/json"};
 await call("Network.clearBrowserCookies");await navigate(base+"/practica");
 assert.equal(await evaluate("(async()=>{const r=await fetch('/api/practice/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'fixture-student',password:'synthetic-student-rotated-42'})});return r.status})()"),200);
 await navigate(base+"/practica");
 await until(async()=>await evaluate("document.body.innerText.includes('Revisada · en deliberación')"),"student reviewed proposal");
 await until(async()=>await evaluate("document.querySelector('[aria-label=\"Lista individual de vocabulario\"]')?.innerText.includes('Synthetic reviewed expression context')"),"learner recovers actual published vocabulary UI");
 assert.equal(await evaluate("document.querySelector('#vocab-term')===null"),true,"learner cannot author teacher vocabulary");
 console.log("PASS_BROWSER_VOCABULARY_LEARNER_VIEW: reloaded assigned learner sees exact teacher vocabulary, no authoring controls; synthetic only.");
 await until(async()=>await evaluate("document.body.innerText.includes('Synthetic reviewed question answer')&&document.body.innerText.includes('Respuesta a tu duda')"),"student reload sees teacher answer as linked question response");
 console.log("PASS_BROWSER_LANGUAGE_QUESTION_REPLY: reloaded learner sees the exact authorized teacher answer on the existing exchange.");
 for(const asset of historicalFormats)await verifyHistoricalPlayback(asset);
 console.log("PASS_BROWSER_HISTORY_DECODE_STUDENT: assigned learner retrieves exact M4A and MP3 bytes and decodes/plays both in existing historical players; synthetic only.");
 console.log("PASS_BROWSER_HISTORY_NATIVE_TRANSPORT: both authorized roles, M4A and MP3, finite duration consistent with original, paused position, temporal seek, actual playback and rewind in isolated Chromium; no physical-device acceptance claimed.");
 const historicalFeedbackStudent=await evaluate("(async()=>{const r=await fetch('/api/practice/exchange',{cache:'no-store'});if(!r.ok)throw Error('exchange '+r.status);return (await r.json()).items.filter(x=>x.kind==='history-feedback'&&x.sampleId==="+JSON.stringify(historicalAsset.id)+")})()");
 assert.deepEqual(historicalFeedbackStudent,historicalFeedback);
 await until(async()=>await evaluate("document.body.innerText.includes('Synthetic revised historical observation')&&document.body.innerText.includes('Hablante sin identificar')"),"assigned learner reads exact unresolved historical review");
 console.log("PASS_BROWSER_HISTORICAL_FEEDBACK_READBACK: both assigned roles recover identical source hash, interval, reviewed comment and unresolved attribution; synthetic only.");


 await evaluate("Array.from(document.querySelectorAll('summary')).find(e=>e.textContent.includes('Sugerir o modificar objetivos')).click()");
 const editGoal=async(expr,value)=>evaluate("(()=>{const el="+expr+";Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,"+JSON.stringify(value)+");el.dispatchEvent(new Event('input',{bubbles:true}));return true;})()");
 await editGoal("document.querySelector('#goal-0-original')","Synthetic student draft before publication");
 const referenceExpr="Array.from(document.querySelector('#goal-0-original').closest('form').querySelectorAll('label')).find(l=>l.textContent.startsWith('Referencia o fundamento de origen')).querySelector('textarea')";
 await editGoal(referenceExpr,"Synthetic student draft provenance");
 await evaluate("Array.from(document.querySelectorAll('label')).find(l=>l.textContent.includes('Estoy de acuerdo con estos objetivos y criterios.')).querySelector('input').click()");
 await click("Registrar mi acuerdo");
 await until(async()=>await evaluate("document.body.innerText.includes('Acuerdo del estudiante registrado. Pendiente de publicación docente.')"),"student agreement through real form");
 await evaluate("(()=>{const prior=window.fetch;window.fetch=function(input,init){if(new URL(typeof input==='string'?input:input.url,location.href).pathname==='/api/goals'&&(!init?.method||init.method==='GET')){window.fetch=prior;return Promise.resolve(new Response(JSON.stringify({error:'Synthetic goals unavailable'}),{status:503,headers:{'Content-Type':'application/json'}}));}return prior.call(this,input,init);};return true;})()");
 await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('Actualizar objetivos')).click()");
 await until(async()=>await evaluate("document.body.innerText.includes('Últimos objetivos consultados, sin revalidar')"),"goal history marked unverified");
 assert.equal(await evaluate("document.querySelector('#goal-0-original').value"),"Synthetic student draft before publication");
 assert.equal(await evaluate("document.querySelector('#goal-0-original').disabled"),true);
 const teacherGoals=await fetch(base+"/api/goals",{headers:teacherGoalHeaders});assert.equal(teacherGoals.status,200);
 const gs=(await teacherGoals.json()).state;assert.equal(gs.agreements.length,1);assert.equal(gs.proposals.length,1);
 const publishGoal=await fetch(base+"/api/goals",{method:"POST",headers:teacherGoalHeaders,body:JSON.stringify({kind:"publication",requestId:crypto.randomUUID(),proposalId:gs.proposals[0].id,baseId:null,agreementId:gs.agreements[0].id,agreementReference:"",confirm:true})});assert.equal(publishGoal.status,200);
 const publishedGoal=(await publishGoal.json()).event;
 await evaluate("window.dispatchEvent(new Event('focus'))");
 await until(async()=>await evaluate("document.body.innerText.includes('Vigente · versión 1')&&document.body.innerText.includes('La versión vigente cambió mientras editabas')"),"goal revalidated and stale draft blocked");
 assert.equal(await evaluate("document.querySelector('#goal-0-original').value"),"Synthetic student draft before publication");
 assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Registrar propuesta').disabled"),true);
 await click("Revisar contra versión vigente");await evaluate("document.querySelector('#goal-confirm').click()");
 await click("Registrar propuesta");
 await until(async()=>await evaluate("document.body.innerText.includes('Propuesta registrada; todavía no cambia el objetivo vigente.')"),"student draft rebased and registered");
 const finalGoals=await evaluate("(async()=>{const r=await fetch('/api/goals',{cache:'no-store'});return r.json()})()");
 assert.equal(finalGoals.state.current.publication.id,publishedGoal.id);assert.equal(finalGoals.state.versions.length,1);
 assert.equal(finalGoals.state.proposals.filter(x=>x.baseId===publishedGoal.id&&x.content.objectives[0].original==="Synthetic student draft before publication").length,1);
 // Reuse the currently published wording inside the existing proposal form.
 // The prior agreement must not become a new approval, nor overwrite a draft.
 await click("Usar versión vigente como borrador");
 await until(async()=>await evaluate("document.querySelector('#goal-0-original').value==='Synthetic narrative objective'&&document.body.innerText.includes('Versión vigente copiada como borrador')"),"published wording copied to existing editor");
 assert.equal(await evaluate("document.querySelector('#goal-confirm').checked"),false);
 assert.equal(await evaluate(referenceExpr+".value"),"Synthetic documented source");
 assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Usar versión vigente como borrador').disabled"),true);
 await editGoal("document.querySelector('#goal-0-original')","Synthetic deliberate revision of published objective");
 assert.equal(await evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()==='Registrar propuesta').disabled"),true);
 await evaluate("document.querySelector('#goal-confirm').click()");
 // A matching request id alone cannot authorize a different source or date.
 await evaluate("(()=>{const old=window.fetch;window.fetch=async function(input,init){const r=await old.call(this,input,init);if(new URL(typeof input==='string'?input:input.url,location.href).pathname==='/api/goals'&&init?.method==='POST'&&r.ok){const d=await r.clone().json();if(d.event?.kind==='proposal'){window.fetch=old;d.event.content.objectives[0].provenance.reference='Synthetic altered receipt source';return new Response(JSON.stringify(d),{status:r.status,headers:{'Content-Type':'application/json'}});}}return r;};})()");
 await click("Registrar propuesta");
 await until(async()=>await evaluate("document.body.innerText.includes('Comprobante no coincidente')&&document.querySelector('#goal-0-original').value==='Synthetic deliberate revision of published objective'"),"altered source does not clear draft");
 await evaluate("(()=>{const old=window.fetch;window.fetch=async function(input,init){const r=await old.call(this,input,init);if(new URL(typeof input==='string'?input:input.url,location.href).pathname==='/api/goals'&&(!init?.method||init.method==='GET')&&r.ok){window.fetch=old;const d=await r.clone().json(),e=d.state.proposals.find(x=>x.content.objectives[0].original==='Synthetic deliberate revision of published objective');e.content.objectives[0].provenance.date='2000-01-01';return new Response(JSON.stringify(d),{status:r.status,headers:{'Content-Type':'application/json'}});}return r;};})()");
 await click("Consultar si el intento se registró");
 await until(async()=>await evaluate("document.body.innerText.includes('Solicitud recuperada no coincide')&&document.querySelector('#goal-0-original').value==='Synthetic deliberate revision of published objective'"),"altered recovered date does not clear draft");
 await click("Consultar si el intento se registró");
 await until(async()=>await evaluate("document.body.innerText.includes('Registro previo localizado y recuperado.')&&document.querySelector('#goal-0-original').value===''"),"exact persisted proposal recovered");
 console.log("PASS_BROWSER_GOAL_PROVENANCE_RECEIPT: altered source in POST and altered date in readback rejected without clearing draft, exact original request recovered once; no implicit student approval.");
 const copied=await evaluate("(async()=>{const r=await fetch('/api/goals',{cache:'no-store'});return r.json()})()");
 assert.equal(copied.state.current.publication.id,publishedGoal.id);assert.equal(copied.state.versions.length,1);assert.equal(copied.state.agreements.length,1);
 const revision=copied.state.proposals.find(x=>x.content.objectives[0].original==="Synthetic deliberate revision of published objective");
 assert.equal(revision.baseId,publishedGoal.id);assert.equal(revision.derivedFrom,null);assert.equal(revision.content.objectives[0].provenance.reference,"Synthetic documented source");
 console.log("PASS_BROWSER_GOAL_REVISION_BASE: published content reused in existing form, exact publication base, provenance retained, active draft protected, explicit proposal without implicit approval.");
 console.log("PASS_BROWSER_GOAL_DELIBERATION: actual student agreement, teacher publication with learner page open, transient read preserves draft, stale base blocked, deliberate rebase and versioned proposal read-back.");

 // Reuse native fixture audio from the historical import in student practice.
 const learnerFormats=[{bytes:formalM4a(),mime:"audio/mp4",field:"studentId",wrong:"11111111-1111-4111-8111-111111111111"},{bytes:formalPart1(),mime:"audio/mpeg",field:"mimeType",wrong:"audio/wav"}];
 const learnerId=await evaluate("(async()=>{const r=await fetch('/api/practice/auth',{cache:'no-store'});return (await r.json()).studentId})()");
 const learnerFile="document.querySelector('#practice-evidence input[type=file]')";
 const importLearner=async(bytes,name,type)=>evaluate("(()=>{const input="+learnerFile+";const tr=new DataTransfer();tr.items.add(new File([Uint8Array.from(atob("+JSON.stringify(bytes.toString("base64"))+"),c=>c.charCodeAt(0))],"+JSON.stringify(name)+",{type:"+JSON.stringify(type)+"}));input.files=tr.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()");
 for(const f of learnerFormats){
  await evaluate("(()=>{const p=document.querySelector('#practice-evidence');p.querySelectorAll('input[type=checkbox]').forEach(c=>{if(!c.checked)c.click()});})()");
  await until(async()=>await evaluate("!"+learnerFile+".disabled"),"student import available");
  await importLearner(f.bytes,"Synthetic native recording","");
  await until(async()=>await evaluate("Boolean(document.querySelector('.pilot-draft audio')?.readyState>=1&&Array.from(document.querySelectorAll('button')).some(b=>!b.disabled&&b.textContent.trim()==='Compartir con mi docente'))"),"extensionless student audio opened");
  const originalURL=await evaluate("document.querySelector('.pilot-draft audio').src");
  await importLearner(Buffer.from("invalid audio"),"bad.wav","audio/wav");
  await until(async()=>await evaluate("document.body.innerText.includes('No se sustituyó la toma anterior')&&!"+learnerFile+".disabled"),"unplayable replacement preserves old recording");
  assert.equal(await evaluate("document.querySelector('.pilot-draft audio').src"),originalURL);
  await evaluate("(()=>{const prior=window.fetch;window.fetch=async function(input,init){const r=await prior.call(this,input,init);if(new URL(typeof input==='string'?input:input.url,location.href).pathname==='/api/practice/upload'&&r.ok){const d=await r.clone().json();if(d.done&&d.sample){window.fetch=prior;d.sample["+JSON.stringify(f.field)+"]="+JSON.stringify(f.wrong)+";return new Response(JSON.stringify(d),{status:r.status,headers:{'Content-Type':'application/json'}});}}return r;};})()");
  await click("Compartir con mi docente");
  await until(async()=>await evaluate("document.body.innerText.includes('No se recibió un comprobante coincidente')&&Boolean(document.querySelector('.pilot-draft audio'))"),"mismatched receipt refused; draft preserved");
  assert.equal(await evaluate("document.querySelector('.pilot-draft audio').src"),originalURL);
  await click("Compartir con mi docente");
  await until(async()=>await evaluate("document.body.innerText.includes('Muestra recibida y comprobada')&&!document.querySelector('.pilot-draft audio')"),"exact receipt recovered");
  const digest=sha(f.bytes);
  const received=await evaluate("(async()=>{const r=await fetch('/api/practice/samples',{cache:'no-store'});if(!r.ok)throw Error('samples '+r.status);return (await r.json()).samples.filter(s=>s.sha256==="+JSON.stringify(digest)+")})()");
  assert.equal(received.length,1);const sample=received[0];assert.equal(sample.studentId,learnerId);assert.equal(sample.mimeType,f.mime);assert.equal(sample.sizeBytes,f.bytes.length);
  const decoded=await evaluate("(async()=>{const r=await fetch('/api/practice/audio/'+"+JSON.stringify(sample.id)+",{cache:'no-store'});if(!r.ok)throw Error('audio '+r.status);const bytes=await r.arrayBuffer();const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');const ctx=new AudioContext();try{const pcm=await ctx.decodeAudioData(bytes);return {digest,signal:pcm.getChannelData(0).some(v=>Math.abs(v)>0.001),length:pcm.length};}finally{await ctx.close();}})()");
  assert.equal(decoded.digest,digest);assert.ok(decoded.length>0&&decoded.signal);
  const teacherRead=await fetch(base+"/api/practice/audio/"+encodeURIComponent(sample.id),{headers:teacherGoalHeaders});assert.equal(teacherRead.status,200);assert.equal(sha(Buffer.from(await teacherRead.arrayBuffer())),digest);
 }
 console.log("PASS_BROWSER_NATIVE_STUDENT_IMPORT: extensionless M4A/MP3 recognized in existing practice, unplayable replacement preserves prior take, exact bytes and decoded non-silent samples retrieved; synthetic only.");
 console.log("PASS_BROWSER_PRACTICE_RECEIPT_SCOPE: wrong learner or MIME in response refuses confirmation, draft preserved, exact retry yields one persisted receipt and assigned teacher readback; synthetic only.");

 // A transient authentication read must hide private data without destroying a
 // same-session draft. A different learner or revoked cookie must clear it.
 await editGoal("document.querySelector('#goal-0-original')","Synthetic private A draft");
 await evaluate("(()=>{const prior=window.fetch;window.fetch=function(input,init){if(new URL(typeof input==='string'?input:input.url,location.href).pathname==='/api/practice/auth'&&(!init?.method||init.method==='GET')){window.fetch=prior;return Promise.resolve(new Response(JSON.stringify({error:'Synthetic session lookup unavailable'}),{status:503,headers:{'Content-Type':'application/json'}}));}return prior.call(this,input,init);};return true;})()");
 await evaluate("window.dispatchEvent(new Event('focus'))");
 await until(async()=>await evaluate("document.body.innerText.includes('No se pudo revalidar la sesión')&&getComputedStyle(document.querySelector('.pilot-shell')).display==='none'&&document.querySelector('.pilot-shell').inert"),"private workspace withheld on unconfirmed auth");
 assert.equal(await evaluate("document.querySelector('#goal-0-original').value"),"Synthetic private A draft");
 await click("Reintentar verificación");
 await until(async()=>await evaluate("getComputedStyle(document.querySelector('.pilot-shell')).display!=='none'&&document.querySelector('#goal-0-original').value==='Synthetic private A draft'"),"same learner draft restored after auth read");
 await editGoal(referenceExpr,"Synthetic source for stale actor proposal");
 await evaluate("document.querySelector('#goal-confirm').click()");
 await evaluate(chatSummary+".click()");
 await until(async()=>await evaluate("Boolean("+chatPanel+".querySelector('textarea')&&!"+chatPanel+".querySelector('textarea').disabled)"),"old conversation draft ready");
 await editMessage("Synthetic private A message");
 const isolatedTake=wav(32000).toString("base64");
 await evaluate("(()=>{const p=document.querySelector('#practice-evidence');p.querySelectorAll('input[type=checkbox]').forEach(c=>{if(!c.checked)c.click()});})()");
 await until(async()=>await evaluate("!document.querySelector('#practice-evidence input[type=file]').disabled"),"authorized local synthetic import");
 await evaluate("(()=>{const input=document.querySelector('#practice-evidence input[type=file]');const tr=new DataTransfer();tr.items.add(new File([Uint8Array.from(atob("+JSON.stringify(isolatedTake)+"),c=>c.charCodeAt(0))],'synthetic-a.wav',{type:'audio/wav'}));input.files=tr.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()");
 await until(async()=>await evaluate("Boolean(document.querySelector('.pilot-draft audio')?.readyState>=1)"),"A local take ready");
 await accessibleName('.pilot-draft audio',"Escuchar toma local antes de compartir");
 console.log("PASS_BROWSER_MEDIA_ACCESSIBLE_NAME: local audio exposes its purpose in Chromium accessibility tree.");
 await evaluate("(()=>{const input=document.querySelector('#practice-evidence input[type=file]');const tr=new DataTransfer();tr.items.add(new File(['invalid'],'synthetic-invalid.txt'));input.files=tr.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()");
 await until(async()=>await evaluate("document.body.innerText.includes('No se sustituyó la toma anterior')&&Boolean(document.querySelector('.pilot-draft audio'))"),"failed import preserves previous take explicitly");
 assert.equal(await evaluate("(async()=>{const h={'Content-Type':'application/json'};const a=await fetch('/api/practice/auth',{method:'POST',headers:h,body:JSON.stringify({username:'fixture-student-b',password:'synthetic-student-b-42'})});if(!a.ok)return a.status;return (await fetch('/api/practice/auth/change',{method:'POST',headers:h,body:JSON.stringify({newPassword:'synthetic-student-b-42-rotated'})})).status;})()"),200);
 const bBeforeTake=await evaluate("(async()=>{const r=await fetch('/api/practice/samples',{cache:'no-store'});return (await r.json()).samples.map(x=>x.id)})()");
 const bBeforePedagogy=await evaluate("(async()=>({goals:(await(await fetch('/api/goals')).json()).state,items:(await(await fetch('/api/practice/exchange')).json()).items}))()");
 // Even before focus revalidation, the stale page may not upload A's take under B.
 await click("Compartir con mi docente");
 await until(async()=>await evaluate("document.body.innerText.includes('La sesión activa no corresponde a la toma')"),"identity mismatch rejects stale capture");
 assert.deepEqual(await evaluate("(async()=>{const r=await fetch('/api/practice/samples',{cache:'no-store'});return (await r.json()).samples.map(x=>x.id)})()"),bBeforeTake);
 console.log("PASS_BROWSER_CAPTURE_IDENTITY: an old learner draft cannot start an upload after the authenticated cookie changes; rejected replacement preserved prior take explicitly.");
 await click("Enviar al docente");
 await until(async()=>await evaluate(chatPanel+".innerText.includes('La sesión activa no corresponde al expediente abierto.')"),"old message rejected");
 await click("Registrar propuesta");
 await until(async()=>await evaluate("document.querySelector('#goals-heading').closest('section').innerText.includes('La sesión activa no corresponde al expediente abierto.')"),"old proposal rejected");
 assert.deepEqual(await evaluate("(async()=>({goals:(await(await fetch('/api/goals')).json()).state,items:(await(await fetch('/api/practice/exchange')).json()).items}))()"),bBeforePedagogy);
 console.log("PASS_BROWSER_PEDAGOGY_ACTOR: the same-role stale tab cannot send the old learner's message or proposal under the new authenticated identity; second learner unchanged.");
 for(const id of ["samples-heading","history-heading"]){
  await evaluate("document.querySelector('#"+id+"').closest('section').querySelector('button').click()");
  await until(async()=>await evaluate("document.querySelector('#"+id+"').closest('section').innerText.includes('La sesión activa no corresponde al expediente abierto.')"),"stale catalog rejected "+id);
 }
 assert.equal(await evaluate("document.querySelector('#samples-heading').closest('section').querySelectorAll('audio').length"),0);
 assert.equal(await evaluate("document.querySelector('#history-heading').closest('section').querySelectorAll('audio').length"),0);
 console.log("PASS_BROWSER_CATALOG_ACTOR: the stale student cannot load another account's samples or historical sessions; no foreign media is rendered.");
 await evaluate("window.dispatchEvent(new Event('focus'))");
 await until(async()=>await evaluate("Boolean(document.querySelector('#username'))&&document.body.innerText.includes('La sesión activa cambió')&&!document.querySelector('.pilot-shell')&&!document.querySelector('#goal-0-original')"),"different learner clears previous workspace and draft");
 await navigate(base+"/practica");
 await until(async()=>await evaluate("document.body.innerText.includes('Fixture B published narrative goal')&&document.body.innerText.includes('fixture-student-b')"),"separate authenticated learner view");
 assert.equal(await evaluate("document.body.innerText.includes('Synthetic narrative objective')||document.body.innerText.includes('Synthetic private A draft')||document.body.innerText.includes('Synthetic reviewed expression context')"),false);
 assert.equal(await evaluate("(async()=>{const r=await fetch('/api/practice/auth',{method:'DELETE'});return r.status})()"),200);
 await evaluate("window.dispatchEvent(new Event('focus'))");
 await until(async()=>await evaluate("Boolean(document.querySelector('#username'))&&document.body.innerText.includes('La sesión ya no está autorizada')&&!document.querySelector('.pilot-shell')"),"revoked session removes private workspace");
 console.log("PASS_BROWSER_SESSION_REVALIDATION: temporary auth failure withholds view and preserves same-session draft; second learner cookie and logout clear old workspace without navigation.");

 // Local Pre-Alfa handoff is verified only with this existing isolated synthetic provider.
 await call("Network.clearBrowserCookies");await navigate(base+"/expediente");
 assert.equal(await evaluate("(async()=> (await fetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'fixture-owner',password:'synthetic-owner-rotated-42'})})).status)()"),200);
 await navigate(base+"/expediente");await until(async()=>await evaluate("Boolean(document.querySelector('#d02-heading'))"),"owner local proposal test");
 const readD02=()=>evaluate("(async()=> (await(await fetch('/api/d02',{cache:'no-store'})).json()).state)()");
 const localBase=await readD02();assert.ok(localBase.goal);
 const area={id:"local-import-browser",goalIndex:0,criterion:"Synthetic criterion for local handoff",exercise:"Synthetic exercise",relevance:2,practiceUtility:1};
 const rubricRequest={kind:"rubric",requestId:crypto.randomUUID(),expectedHead:localBase.head,goalId:localBase.goal.id,baseId:localBase.rubric?.id??null,confirm:true,areas:[area]};
 assert.equal(await evaluate("(async()=> (await fetch('/api/d02',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify("+JSON.stringify(rubricRequest)+")})).status)()"),200);
 await navigate(base+"/expediente");
 const summarySelector="Array.from(document.querySelectorAll('summary')).find(s=>s.textContent.trim()==='Recuperar una propuesta de revisión local')";
 await until(async()=>await evaluate("Boolean("+summarySelector+")"),"local proposal importer ready");
 const beforeLocal=await readD02(),source=beforeLocal.sources.find(s=>s.kind==="formal-original"&&s.durationMs>100&&beforeLocal.sources.filter(x=>x.kind==="formal-original"&&x.sha256===s.sha256).length===1);assert.ok(source);
 const hash=n=>n.repeat(64),localGoal="private-local-goal-"+hash("3").slice(0,16),localRubric="private-local-rubric-"+hash("4").slice(0,16);
 const raw={id:"local-observation-1",clipId:"synthetic-local-clip",productionId:"synthetic-local-production",startMs:0,endMs:100,areaId:area.id,taskClass:"narrative",context:"Synthetic local evidence",comparisonKey:"synthetic-local-feature",language:"es",speaker:"student",help:"none",quality:"adequate",coverage:"complete",opportunity:"eligible",outcome:"success",independent:true,impact:0,reason:"Synthetic private draft review",audioReviewed:true};
 const cooked={...raw,sourceId:"local-formal-original",sourceSha256:source.sha256,sessionId:"local-formal-session",modality:"oral",phase:"base",reviewedBy:"local-teacher-attestation-not-authenticated",attribution:"teacher-reviewed",order:10000000,heardText:"SYNTHETIC PRIVATE TEXT NOT IMPORTED"};
 const exportData={schema:"abdf-private-d02-draft/v1",publication:false,packetSha256:hash("1"),sourceReceiptSha256:hash("2"),goalSourceSha256:hash("3"),rubricSha256:hash("4"),kernelSha256:hash("6"),adapterSha256:hash("7"),attestation:{privateDraftOnly:true,teacherRoleAttested:true,approved:true,rubricSha256:hash("4"),goalSourceSha256:hash("3")},rawObservations:[raw],draft:{status:"PRIVATE_DRAFT_TEACHER_REVIEW_REQUIRED",publication:false,input:{goal:{id:localGoal,version:1,targetLanguage:"es"},rubric:{id:localRubric,goalId:localGoal,goalVersion:1,scale:"binary-reviewed-opportunity",areas:[area]},sources:[{id:"local-formal-original",sessionId:"local-formal-session",kind:"formal-original",sha256:source.sha256,durationMs:source.durationMs}],observations:[cooked]},result:{untrusted:"synthetic result not imported"}}};
 await evaluate("("+summarySelector+").click()");
 const localDetails="("+summarySelector+").parentElement";
 await evaluate("(()=>{const x="+localDetails+".querySelector('input[type=file]'),dt=new DataTransfer();dt.items.add(new File(["+JSON.stringify(JSON.stringify(exportData))+"],'synthetic-local-draft.json',{type:'application/json'}));x.files=dt.files;x.dispatchEvent(new Event('change',{bubbles:true}));})()");
 await until(async()=>await evaluate("Boolean("+localDetails+".querySelector('select option[value=\"local-observation-1\"]'))"),"local proposal parsed");
 await evaluate("(()=>{const x="+localDetails+".querySelector('select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(x,'local-observation-1');x.dispatchEvent(new Event('change',{bubbles:true}));})()");
 await click("Cargar propuesta en formulario");
 const obsForm="document.querySelector('[name=localGoalReviewed]').form";
 await until(async()=>await evaluate("Boolean(document.querySelector('[name=localGoalReviewed]'))"),"local observation staged");
 const staged=await evaluate("(()=>{const f="+obsForm+";return {source:f.querySelector('select').value,start:f.elements.startMs.value,end:f.elements.endMs.value,attribution:f.elements.attribution.value,order:f.elements.order.value,listened:f.elements.listened.checked,goal:f.elements.localGoalReviewed.checked,leaked:f.innerText.includes('SYNTHETIC PRIVATE TEXT NOT IMPORTED')}})()");
 assert.deepEqual(staged,{source:source.id,start:"0",end:"100",attribution:"unresolved",order:"",listened:false,goal:false,leaked:false});
 assert.equal((await readD02()).head,beforeLocal.head,"prefill must not write any event");
 await evaluate("(()=>{const f="+obsForm+",a=f.elements.attribution,o=f.elements.order;Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(a,'teacher-reviewed');a.dispatchEvent(new Event('change',{bubbles:true}));Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(o,'1');o.dispatchEvent(new Event('input',{bubbles:true}));f.elements.localGoalReviewed.click();f.elements.listened.click();})()");
 assert.equal(await evaluate(obsForm+".elements.localGoalReviewed.checked&&"+obsForm+".elements.listened.checked"),true);
 await evaluate("(()=>{const f="+obsForm+",r=f.elements.reason;Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(r,'Synthetic reviewed in native form');r.dispatchEvent(new Event('input',{bubbles:true}));})()");
 assert.equal(await evaluate("!"+obsForm+".elements.localGoalReviewed.checked&&!"+obsForm+".elements.listened.checked"),true);
 await evaluate("(()=>{const f="+obsForm+";f.elements.localGoalReviewed.click();f.elements.listened.click();})()");
 await click("Registrar observación");
 await until(async()=>{const st=await readD02();return st.observations.some(o=>o.payload.reason==="Synthetic reviewed in native form"&&o.payload.sourceId===source.id)},"native observation recorded");
 const finalLocal=await readD02(),nativeLocal=finalLocal.observations.find(o=>o.payload.reason==="Synthetic reviewed in native form");
 assert.equal(nativeLocal.payload.sourceSha256,source.sha256);assert.equal(nativeLocal.payload.reviewedBy,"owner");assert.equal(nativeLocal.payload.startMs,0);assert.equal(nativeLocal.payload.endMs,100);assert.equal(finalLocal.observations.length,beforeLocal.observations.length+1);assert.deepEqual(finalLocal.publication,beforeLocal.publication);
 console.log("PASS_BROWSER_LOCAL_D02_HANDOFF: isolated synthetic local draft, exact original and active rubric, native form only, no imported consent/order/score/raw text, fresh attestations and exact private receipt.");

 console.log("PASS_BROWSER_WORKSPACE: 390x844 and 1440x900, section navigation, headings, draft framework, provenance/review, consent disabled and read-only preview. Synthetic only.");
 }
}catch(e){console.error(String(e));process.exitCode=1;}
finally{
 if(ws?.readyState===WebSocket.OPEN){try{await call("Browser.close");}catch{}ws.close();}
 if(browser&&!browser.killed)browser.kill();server.kill();await wait(500);
 await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});
}
