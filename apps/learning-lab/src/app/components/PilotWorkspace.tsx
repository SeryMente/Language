"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {PilotExchangePanel} from "./PilotExchangePanel";
import {PilotHistoryPanel} from "./PilotHistoryPanel";
import {PilotGoalsPanel,type ObjectiveCoverage} from "./PilotGoalsPanel";
import {PilotD02Panel} from "./PilotD02Panel";
import {PilotReportPanel,useStudentReport,type Report,type StudentReportView} from "./PilotReportPanel";
import type {PublishedPlanDecision} from "@/lib/pilot-drive";
import {PilotContactPanel} from "./PilotContactPanel";
import {PilotProfilePanel} from "./PilotProfilePanel";
import {PilotStudentPreview} from "./PilotStudentPreview";
import {INITIAL_TASK,QUESTION_TASK,isFreeCaptureTask,practiceTaskLabel} from "@/lib/pilot-practice-task";
import {CheckCircle2,LogOut,Square,Upload,RefreshCw,ArrowLeft,ShieldCheck} from "lucide-react";
type Role="owner"|"student";
type Me={username:string;role:Role;studentId?:string;forcePasswordChange:boolean};
type Sample={id:string;draftId:string;studentId:string;mimeType:string;sizeBytes:number;sha256:string;createdAt:string;task:string;planAgreementId?:string};
type PracticeTask={id:string;title:string;instruction:string;steps?:string[];materials?:string;success?:string;planAgreementId?:string};
const taskKey=(t:PracticeTask)=>t.id+(t.planAgreementId?":"+t.planAgreementId:"");
const initialTask:PracticeTask={id:INITIAL_TASK,title:"¿Cómo contarías la escena del pozo?",instruction:"Cuenta con tus propias palabras qué ocurrió en el encuentro de Jesús con la mujer en el pozo (Juan 4). ¿Qué la sorprendió y qué pasó después?"};
const questionTask:PracticeTask={id:QUESTION_TASK,title:"¿Qué duda de español surgió hoy?",instruction:"Graba tu pregunta o describe la situación lingüística que quieres consultar. Comparte solo lo que tienes derecho a grabar. Tu docente podrá escuchar y responder sin convertir la duda en una medición automática."};
function agreedTask(report:Report,decision:PublishedPlanDecision|null):PracticeTask|null{
 if(report.status!=="published"||!report.planId||!report.exercise||decision?.planId!==report.planId||decision.decision!=="agree")return null;
 return {id:"plan-"+report.planId,planAgreementId:decision.id,title:"Tu práctica acordada",instruction:report.exercise,steps:report.plan?.steps,materials:report.plan?.materials,success:report.successMeasure};
}
type Draft={blob:Blob;id:string;mimeType:string;task:PracticeTask};
type UploadResult={done:boolean;sample?:Sample;token?:string;nextOffset?:number;chunkBytes?:number};
const MAX=25*1024*1024,CHUNK=1024*1024,NOTICE="abdf-pilot-audio-v1";
const allowed=new Set(["audio/webm","audio/mp4","audio/mpeg","audio/wav","audio/x-wav","audio/ogg","audio/flac","audio/aac","audio/x-m4a","audio/aiff","audio/x-aiff","audio/3gpp","audio/3gpp2","audio/x-flac","video/mp4"]);
async function audioMime(blob:Blob,fileName=""){
 const mime=blob.type.split(";")[0].trim().toLowerCase();if(allowed.has(mime))return mime;
 const ext=fileName.toLowerCase().split(".").pop();
 const named=({m4a:"audio/mp4",mp4:"audio/mp4",mp3:"audio/mpeg",wav:"audio/wav",webm:"audio/webm",ogg:"audio/ogg",opus:"audio/ogg",flac:"audio/flac",aac:"audio/aac",aiff:"audio/aiff",aif:"audio/aiff","3gp":"audio/3gpp"} as Record<string,string>)[ext||""];
 if(named)return named;
 // Existing native formats only. A header alone does not prove decodability.
 const h=new Uint8Array(await blob.slice(0,12).arrayBuffer());
 if(h.length>=8&&String.fromCharCode(...h.slice(4,8))==="ftyp")return "audio/mp4";
 if(h.length>=4&&(String.fromCharCode(...h.slice(0,3))==="ID3"||h[0]===255&&(h[1]&224)===224&&(h[1]&6)===2))return "audio/mpeg";
 if(h.length>=12&&String.fromCharCode(...h.slice(0,4))==="RIFF"&&String.fromCharCode(...h.slice(8,12))==="WAVE")return "audio/wav";
 return "";
}
// Do not discard the preceding local recording before the candidate opens.
function opensLocally(url:string):Promise<boolean>{
 return new Promise(resolve=>{
  const audio=new Audio();let done=false;
  const finish=(ok:boolean)=>{if(done)return;done=true;window.clearTimeout(timer);audio.onloadedmetadata=null;audio.onerror=null;audio.removeAttribute("src");audio.load();resolve(ok);};
  const timer=window.setTimeout(()=>finish(false),10000);
  audio.preload="metadata";audio.onloadedmetadata=()=>finish(true);audio.onerror=()=>finish(false);audio.src=url;audio.load();
 });
}
async function json<T>(path:string,init:RequestInit={}):Promise<T>{
 const r=await fetch(path,{...init,cache:"no-store",credentials:"same-origin"});const d=await r.json().catch(()=>({}));
 if(!r.ok)throw new Error(typeof d.error==="string"?d.error:"No se pudo completar la operación ("+r.status+").");
 return d as T;
}
function post<T>(path:string,value:unknown){return json<T>(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(value)});}
function Brand(){return <Link href="/" aria-label="ABDF Language Lab, inicio" className="abdf-brand-art"/>;}
export function SampleList({samples,loading,error,onRefresh,audioURL}:{samples:Sample[]|null;loading:boolean;error:string;onRefresh:()=>void;audioURL?:(id:string)=>string}){
 return <section className="pilot-panel" aria-labelledby="samples-heading">
  <div className="pilot-panel-head"><div><h2 id="samples-heading">Muestras compartidas</h2><p>Grabaciones recibidas y verificadas por el servidor.</p></div><button className="button-secondary" disabled={loading} onClick={onRefresh}><RefreshCw size={16}/> Actualizar</button></div>
  {loading?<p role="status">Consultando expediente privado…</p>:null}
  {error?<p className="notice error" role="alert">{error}</p>:null}
  {samples!==null&&!loading&&!error&&samples.length===0?<p className="notice">Aún no hay muestras compartidas.</p>:null}
  {samples?.map(s=><article className="pilot-sample" data-abdf-task={s.task} data-abdf-sample={s.id} key={s.id}>
   <div className="pilot-panel-head"><div><strong>{practiceTaskLabel(s.task)}</strong><p>{new Date(s.createdAt).toLocaleString("es-MX")} · {(s.sizeBytes/1048576).toFixed(2)} MB</p></div><span className="pilot-status"><CheckCircle2 size={17}/> Recibida</span></div>
   <audio controls preload="none" aria-label={s.task===QUESTION_TASK?"Escuchar duda lingüística compartida":"Escuchar muestra compartida"} src={audioURL?audioURL(s.id):"/api/practice/audio/"+encodeURIComponent(s.id)} onError={e=>{const el=e.currentTarget;el.title="No se pudo reproducir. Vuelve a autenticarte o actualiza.";}}/>
   <details><summary>Comprobante de integridad</summary><code className="pilot-hash">{s.sha256}</code><p>Identificador: {s.id}</p><p>Actividad: {s.task}</p>{s.planAgreementId?<p>Acuerdo: {s.planAgreementId}</p>:!isFreeCaptureTask(s.task)?<p>Registro anterior sin identificador de acuerdo.</p>:null}</details>
  </article>)}
 </section>;
}
export function Capture({onSaved,studentId,readOnly=false,reportView=null,reportChecking=false,reportFailed=false}:{onSaved:()=>Promise<void>;studentId?:string;readOnly?:boolean;reportView?:StudentReportView|null;reportChecking?:boolean;reportFailed?:boolean}){
 const [chosen,setChosen]=useState<PracticeTask>(initialTask);
 const plan=reportView&&!reportChecking&&!reportFailed?agreedTask(reportView.report,reportView.planDecision):null;
 const planError=reportFailed?"No se confirmó el plan acordado. Actualiza el informe para consultarlo.":"";
 const [recordingConsent,setRecordingConsent]=useState(false),[storageConsent,setStorageConsent]=useState(false);
 const [draft,setDraft]=useState<Draft|null>(null),[preview,setPreview]=useState(""),[previewOK,setPreviewOK]=useState(false);
 const [recording,setRecording]=useState(false),[busy,setBusy]=useState(false),[elapsed,setElapsed]=useState(0);
 const [progress,setProgress]=useState<number|null>(null),[error,setError]=useState(""),[message,setMessage]=useState("");
 const [receipt,setReceipt]=useState<Sample|null>(null);
 const task=draft?.task??chosen,staleTask=!isFreeCaptureTask(task.id)&&(!plan||taskKey(task)!==taskKey(plan));
 const rec=useRef<MediaRecorder|null>(null),stream=useRef<MediaStream|null>(null),start=useRef(0),mounted=useRef(true),lock=useRef(false),ticket=useRef<{draftId:string;token:string}|null>(null);
  const previewRef=useRef("");
 const clearDraft=()=>{if(previewRef.current)URL.revokeObjectURL(previewRef.current);previewRef.current="";setPreview("");setPreviewOK(false);setDraft(null);};
 const stop=useCallback(()=>{if(rec.current?.state==="recording")rec.current.stop();},[]);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(rec.current?.state==="recording"){rec.current.onstop=null;rec.current.stop();}stream.current?.getTracks().forEach(t=>t.stop());if(previewRef.current)URL.revokeObjectURL(previewRef.current);};},[]);

 useEffect(()=>{if(!recording)return;const timer=window.setInterval(()=>setElapsed(Math.floor((Date.now()-start.current)/1000)),500);return()=>clearInterval(timer);},[recording]);
 const select=async(blob:Blob,name="",fixedTask=task)=>{
  if(readOnly||lock.current||!mounted.current)return;
  lock.current=true;setBusy(true);setError("");let candidate="";
  try{
   if(!blob.size||blob.size>MAX)throw Error("Formato no admitido, audio vacío o superior a 25 MB.");
   const mime=await audioMime(blob,name);
   if(!mime)throw Error("Formato de audio no admitido.");
   if(!mounted.current)return;
   candidate=URL.createObjectURL(blob.slice(0,blob.size,mime));
   if(draft&&!await opensLocally(candidate))throw Error("El navegador no pudo abrir la nueva toma.");
   if(!mounted.current)return;
   setMessage("");setReceipt(null);setProgress(null);setPreviewOK(false);ticket.current=null;
   if(previewRef.current)URL.revokeObjectURL(previewRef.current);
   previewRef.current=candidate;candidate="";setPreview(previewRef.current);setDraft({blob,id:crypto.randomUUID(),mimeType:mime,task:fixedTask});
  }catch(e){if(mounted.current)setError((e instanceof Error?e.message:"No se pudo abrir el audio.")+" "+(draft?"No se sustituyó la toma anterior; sigue disponible para escuchar o descartar.":"Conserva el original."));}
  finally{if(candidate)URL.revokeObjectURL(candidate);lock.current=false;if(mounted.current)setBusy(false);}
 };
 const startRecording=async()=>{
  if(readOnly||!recordingConsent||lock.current||staleTask)return;
  lock.current=true;setBusy(true);setError("");setMessage("");setElapsed(0);
  try{
   if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==="undefined")throw new Error("Este dispositivo no permite grabar aquí. Importa una grabación de tu aplicación de audio.");
   const input=await navigator.mediaDevices.getUserMedia({audio:true,video:false});stream.current=input;
   if(!mounted.current){input.getTracks().forEach(t=>t.stop());return;}
   const chosen=["audio/mp4","audio/webm;codecs=opus","audio/webm","audio/ogg;codecs=opus"].find(m=>MediaRecorder.isTypeSupported(m));
   const recorder=new MediaRecorder(input,chosen?{mimeType:chosen}:undefined);rec.current=recorder;
   const chunks:Blob[]=[];let total=0,failed=false;
   recorder.ondataavailable=e=>{if(e.data.size){chunks.push(e.data);total+=e.data.size;if(total>MAX){failed=true;if(recorder.state==="recording")recorder.stop();}}};
   recorder.onerror=()=>{failed=true;if(recorder.state==="recording")recorder.stop();};
   recorder.onstop=()=>{
    input.getTracks().forEach(t=>t.stop());stream.current=null;rec.current=null;
    if(!mounted.current)return;setRecording(false);
    if(failed){setError("La grabación se interrumpió o superó el límite. No se compartió ninguna toma.");return;}
    const blob=new Blob(chunks,{type:recorder.mimeType||chunks[0]?.type||""});
    void select(blob,"",task);
   };
   recorder.start(1000);start.current=Date.now();setRecording(true);
  }catch(e){stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;setError(e instanceof Error?e.message:"No se pudo acceder al micrófono.");}
  finally{lock.current=false;setBusy(false);}
 };
 const share=async()=>{
  if(readOnly||!studentId||!draft||!recordingConsent||!storageConsent||!previewOK||lock.current)return;
  lock.current=true;setBusy(true);setError("");setMessage("");setReceipt(null);
  try{
   const digest=await crypto.subtle.digest("SHA-256",await draft.blob.arrayBuffer());
   const sha256=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
   const active=()=>{if(!mounted.current)throw new Error("La sesión de la toma ya no está abierta.");};
   active();
   const begin=()=>{active();return post<UploadResult>("/api/practice/samples",{expectedStudentId:studentId,draftId:draft.id,mimeType:draft.mimeType,sizeBytes:draft.blob.size,sha256,noticeVersion:NOTICE,recording:true,storage:true,task:draft.task.id,...(draft.task.planAgreementId?{planAgreementId:draft.task.planAgreementId}:{})});};
   const status=(token:string)=>json<UploadResult>("/api/practice/upload",{method:"POST",headers:{"x-abdf-upload":token,"x-abdf-status":"1"}});
   let result:UploadResult;let token=ticket.current?.draftId===draft.id?ticket.current.token:"";
   if(token){try{result=await status(token);}catch{result=await begin();if(result.token){token=result.token;ticket.current={draftId:draft.id,token};}}}
   else {result=await begin();if(result.token){token=result.token;ticket.current={draftId:draft.id,token};}}
   let iterations=0;
   while(!result.done){
    active();
    if(!token)throw new Error("No se inició una sesión de carga.");
    const offset=result.nextOffset;
    if(typeof offset!=="number"||!Number.isSafeInteger(offset)||offset<0||offset>=draft.blob.size||++iterations>Math.ceil(draft.blob.size/CHUNK)+4)throw new Error("No se pudo comprobar la continuidad de la carga.");
    setProgress(Math.floor(100*offset/draft.blob.size));
    const next=await json<UploadResult>("/api/practice/upload",{method:"POST",headers:{"x-abdf-upload":token,"x-abdf-offset":String(offset),"Content-Type":"application/octet-stream"},body:draft.blob.slice(offset,offset+CHUNK)});
    if(!next.done&&(typeof next.nextOffset!=="number"||next.nextOffset<=offset))throw new Error("Drive no confirmó el bloque. Reintenta conservando la toma.");
    result=next;
   }
   active();
   if(!result.sample||typeof result.sample.id!=="string"||!result.sample.id||result.sample.studentId!==studentId||result.sample.mimeType!==draft.mimeType||result.sample.draftId!==draft.id||result.sample.sha256!==sha256||result.sample.sizeBytes!==draft.blob.size||result.sample.task!==draft.task.id||result.sample.planAgreementId!==draft.task.planAgreementId)throw new Error("No se recibió un comprobante coincidente. Conserva la toma.");
   setReceipt(result.sample);setProgress(100);setMessage(draft.task.id===QUESTION_TASK?"Duda recibida y comprobada. Tu docente ya puede escucharla en el expediente.":"Muestra recibida y comprobada. Tu docente ya puede abrirla en el expediente.");ticket.current=null;clearDraft();
   if(mounted.current)await onSaved();
  }catch(e){if(mounted.current)setError(e instanceof Error?e.message:"La toma no está confirmada. Reintenta.");}
  finally{setBusy(false);lock.current=false;}
 };
 return <section className="pilot-panel">
  <div className="pilot-panel-head"><div><span className="eyebrow">Práctica oral</span><h2 className="pilot-task-title">{task.title}</h2></div>{task.id===initialTask.id?<span className="pilot-status"><span aria-hidden="true" className="abdf-icon" data-glyph="muestras"/> 1 minuto aprox.</span>:null}</div>
  <div className="field"><label htmlFor="practice-task">Actividad</label><select id="practice-task" value={taskKey(chosen)} disabled={readOnly||!!draft||recording||busy} onChange={e=>{setChosen(e.target.value===INITIAL_TASK?initialTask:e.target.value===QUESTION_TASK?questionTask:plan&&e.target.value===taskKey(plan)?plan:chosen);setRecordingConsent(false);setStorageConsent(false);setReceipt(null);setMessage("");setProgress(null);setError("");}}><option value={INITIAL_TASK}>Relato inicial</option><option value={QUESTION_TASK}>Duda lingüística</option>{plan?<option value={taskKey(plan)}>Práctica acordada</option>:null}{!isFreeCaptureTask(chosen.id)&&(!plan||taskKey(chosen)!==taskKey(plan))?<option value={taskKey(chosen)}>Acuerdo anterior</option>:null}</select></div>
  <p className="pilot-intro">{task.instruction}</p>{task.steps?.length?<ol>{task.steps.map((s,i)=><li key={i}>{s}</li>)}</ol>:null}{task.materials?<p>Materiales: {task.materials}</p>:null}{task.success?<p>Qué observar: {task.success}</p>:null}
  {task.id===initialTask.id?<p className="pilot-muted" lang="en">Tell the story in your own Spanish. Try a short retelling, listen to it, and share the take you want your teacher to hear.</p>:null}{planError?<p className="pilot-muted" role="status">{planError}</p>:null}{staleTask?<p className="notice">{reportChecking?"Verificando el acuerdo de esta práctica.":"El plan ya no está confirmado como vigente. Conserva la toma; no se reasignará a otra actividad."}</p>:null}
  <div className="pilot-consent"><ShieldCheck size={20}/><div><strong>Tú decides qué compartir.</strong><p>La grabación se guardará de forma privada y solo estará disponible para tu cuenta y tu docente. Esta práctica no envía audio a IA. Puedes escucharla antes de compartirla.</p></div></div>
  {readOnly?<p className="notice">Vista de consulta: la toma privada local solo existe en la sesión del estudiante.</p>:null}
  <label className="pilot-check"><input type="checkbox" checked={recordingConsent} disabled={readOnly||recording||busy} onChange={e=>setRecordingConsent(e.target.checked)}/> Autorizo grabar mi voz o compartir una grabación que tengo derecho a utilizar.</label>
  <label className="pilot-check"><input type="checkbox" checked={storageConsent} disabled={readOnly||busy} onChange={e=>setStorageConsent(e.target.checked)}/> Autorizo guardar esta muestra en el expediente privado y que mi docente la escuche.</label>
  <div className="pilot-actions">
   {recording?<button className="button-danger" onClick={stop}><Square size={17}/> Detener · {Math.floor(elapsed/60)}:{String(elapsed%60).padStart(2,"0")}</button>:<button className="button-primary" disabled={readOnly||!recordingConsent||busy||staleTask} onClick={startRecording}><span aria-hidden="true" className="abdf-icon" data-glyph="grabar"/> {draft?"Grabar otra toma":task.id===QUESTION_TASK?"Grabar mi duda":"Grabar mi relato"}</button>}
   <label className="button-secondary pilot-import"><Upload size={17}/> Importar audio<input type="file" accept="audio/*,.m4a,.mp4,.mp3,.wav,.webm,.ogg,.flac,.aac,.aiff,.3gp" disabled={readOnly||!recordingConsent||busy||recording||staleTask} onChange={e=>{const f=e.target.files?.[0];if(f)void select(f,f.name);e.currentTarget.value="";}}/></label>
  </div>
  {recording?<p className="notice" role="status">Grabando… detén la toma cuando termines.</p>:null}
  {draft&&preview?<div className="pilot-draft"><h2>Escucha antes de compartir</h2><audio key={preview} controls src={preview} preload="metadata" aria-label="Escuchar toma local antes de compartir" onLoadedMetadata={()=>setPreviewOK(true)} onCanPlay={()=>setPreviewOK(true)} onError={()=>{setPreviewOK(false);setError("El navegador no puede reproducir este audio. Importa otra toma compatible.");}}/><p>{(draft.blob.size/1048576).toFixed(2)} MB · Aún no compartida. Si cierras la pestaña antes de recibir confirmación, conserva el original.</p><div className="pilot-actions"><button className="button-primary" disabled={readOnly||!studentId||busy||recording||!recordingConsent||!storageConsent||!previewOK} onClick={share}><span aria-hidden="true" className="abdf-icon" data-glyph="publicar"/> {busy?"Comprobando carga…":"Compartir con mi docente"}</button><button className="button-secondary" disabled={busy||recording} onClick={()=>{clearDraft();ticket.current=null;setError("");setProgress(null);}}>Descartar toma local</button></div></div>:null}
  {progress!==null&&busy?<div role="status"><progress max={100} value={progress} aria-label="Progreso de envío de la toma"/><span> {progress}% enviado; pendiente de comprobación.</span></div>:null}
  {error?<p className="notice error" role="alert">{error}</p>:null}
  {message?<p className="notice success" role="status"><CheckCircle2 size={17}/> {message}</p>:null}
  {receipt?<p className="pilot-muted">Comprobante: <code className="pilot-hash">{receipt.sha256}</code></p>:null}
 </section>;
}
export function PilotWorkspace({role}:{role:Role}){
 const isStudent=role==="student", authPath=isStudent?"/api/practice/auth":"/api/auth/me",loginPath=isStudent?"/api/practice/auth":"/api/auth/login";
 const [me,setMe]=useState<Me|null>(null),[checking,setChecking]=useState(true),[busy,setBusy]=useState(false);
 const [username,setUsername]=useState(""),[password,setPassword]=useState(""),[next,setNext]=useState(""),[confirm,setConfirm]=useState("");
 const [error,setError]=useState(""),[samples,setSamples]=useState<Sample[]|null>(null),[sampleError,setSampleError]=useState(""),[loading,setLoading]=useState(false);
 const generation=useRef(0),accessFlight=useRef<AbortController|null>(null);const [previewOpen,setPreviewOpen]=useState(false),[coverage,setCoverage]=useState<ObjectiveCoverage|null>(null);
 const [access,setAccess]=useState<"verified"|"checking"|"unavailable">("verified");
 const clearAccess=useCallback((message="")=>{
  generation.current++;accessFlight.current?.abort();accessFlight.current=null;
  setPreviewOpen(false);setCoverage(null);setMe(null);setSamples(null);setSampleError("");setLoading(false);setUsername("");setPassword("");setNext("");setConfirm("");setAccess("verified");setError(message);
 },[]);
 const studentReport=useStudentReport(isStudent&&me&&!me.forcePasswordChange?(me.studentId??null):null);
 const load=useCallback(async(identity:Me)=>{
  const epoch=generation.current;setLoading(true);setSampleError("");
  try{const d=await json<{samples:Sample[];role:Role}>("/api/practice/samples",{headers:{"x-abdf-expected-actor":identity.role==="owner"?"owner":"student:"+(identity.studentId??"")}});if(d.role!==role)throw new Error("La sesión activa corresponde a otro rol.");if(generation.current===epoch)setSamples(d.samples);}
  catch(e){if(generation.current===epoch){setSamples(null);setSampleError(e instanceof Error?e.message:"No se pudo recuperar el expediente.");}}
  finally{if(generation.current===epoch)setLoading(false);}
 },[role]);
 useEffect(()=>{let live=true;json<Me>(authPath).then(d=>{if(live&&d.role===role){setMe(d);if(!d.forcePasswordChange)void load(d);}}).catch(()=>{}).finally(()=>{if(live)setChecking(false);});return()=>{live=false;generation.current++;};},[authPath,role,load]);
 // A cookie can be revoked or replaced by another assigned learner in a
 // different tab. Never attach that session's data to an old workspace.
 const revalidateAccess=useCallback(async()=>{
  if(!me||busy||accessFlight.current)return;
  const epoch=generation.current,controller=new AbortController();accessFlight.current=controller;setAccess("checking");
  try{
   const r=await fetch(authPath,{cache:"no-store",credentials:"same-origin",signal:controller.signal});
   if(generation.current!==epoch||controller.signal.aborted)return;
   if(r.status===401||r.status===403){clearAccess("La sesión ya no está autorizada. Vuelve a iniciar sesión.");return;}
   if(!r.ok)throw Error("No se confirmó el acceso.");
   const current=await r.json() as Me;
   if(generation.current!==epoch||controller.signal.aborted)return;
   if(current.role!==me.role||current.username!==me.username||current.studentId!==me.studentId||current.forcePasswordChange!==me.forcePasswordChange){
    clearAccess("La sesión activa cambió. Vuelve a iniciar sesión para abrir el expediente correcto.");return;
   }
   setAccess("verified");
  }catch{
   if(generation.current===epoch&&!controller.signal.aborted){
    document.querySelectorAll<HTMLMediaElement>(".pilot-shell audio, .pilot-shell video").forEach(a=>a.pause());
    setAccess("unavailable");
   }
  }finally{if(accessFlight.current===controller)accessFlight.current=null;}
 },[authPath,busy,clearAccess,me]);
 useEffect(()=>{
  if(!me||me.forcePasswordChange)return;
  const visible=()=>{if(document.visibilityState==="visible")void revalidateAccess();};
  window.addEventListener("focus",visible);document.addEventListener("visibilitychange",visible);window.addEventListener("pageshow",visible);
  return()=>{window.removeEventListener("focus",visible);document.removeEventListener("visibilitychange",visible);window.removeEventListener("pageshow",visible);};
 },[me,revalidateAccess]);
 useEffect(()=>()=>{accessFlight.current?.abort();accessFlight.current=null;},[]);
 const login=async()=>{
  setBusy(true);setError("");try{await post(loginPath,{username,password});setPassword("");const d=await json<Me>(authPath);if(d.role!==role)throw new Error("El acceso no corresponde a este rol.");setMe(d);if(!d.forcePasswordChange)void load(d);}catch(e){setError(e instanceof Error?e.message:"No se pudo iniciar sesión.");}finally{setBusy(false);}
 };
 const rotate=async()=>{
  setBusy(true);setError("");try{if(next.length<8||next!==confirm)throw new Error("Usa al menos 8 caracteres y confirma la contraseña.");if(!me)throw Error("No se confirmó la cuenta.");await json(isStudent?"/api/practice/auth/change":"/api/auth/change-password",{method:"POST",headers:{"Content-Type":"application/json","x-abdf-expected-actor":me.role==="owner"?"owner":"student:"+(me.studentId??"")},body:JSON.stringify({newPassword:next})});setNext("");setConfirm("");const d=await json<Me>(authPath);if(d.role!==role||d.forcePasswordChange)throw new Error("El cambio no está confirmado.");setMe(d);void load(d);}catch(e){setError(e instanceof Error?e.message:"No se confirmó el cambio.");}finally{setBusy(false);}
 };
 const logout=async()=>{
  setBusy(true);setError("");try{await json(isStudent?"/api/practice/auth":"/api/auth/logout",{method:isStudent?"DELETE":"POST"});clearAccess();}catch{setError("No se pudo cerrar la sesión.");}finally{setBusy(false);}
 };
 if(checking)return <main className="login-screen"><section className="login-card"><Brand/><p role="status">Comprobando acceso…</p></section></main>;
 if(!me||me.forcePasswordChange)return <main className="login-screen"><section className="login-card">
  <Brand/><Link href="/" className="pilot-back"><ArrowLeft size={16}/> Cambiar rol</Link>
  <div className="eyebrow">{isStudent?"Estudiante":"Docente"}</div><h1 className="page-title">{me?"Establece tu contraseña":"Acceso "+(isStudent?"a tu práctica":"al expediente")}</h1>
  {!me?<form onSubmit={e=>{e.preventDefault();void login();}}><div className="field"><label htmlFor="username">Usuario o correo</label><input id="username" autoComplete="username" value={username} onChange={e=>setUsername(e.target.value)} required/></div><div className="field"><label htmlFor="password">Contraseña</label><input id="password" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/></div><button className="button-primary" disabled={busy||!username||!password}>{busy?"Verificando…":"Entrar"}</button></form>:<form onSubmit={e=>{e.preventDefault();void rotate();}}><p>Antes de acceder a los datos, elige una contraseña personal de al menos 8 caracteres.</p><div className="field"><label htmlFor="new-password">Nueva contraseña</label><input id="new-password" type="password" autoComplete="new-password" value={next} onChange={e=>setNext(e.target.value)} minLength={8} required/></div><div className="field"><label htmlFor="confirm">Confirmar</label><input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} required/></div><button className="button-primary" disabled={busy||next.length<8||next!==confirm}>Guardar y continuar</button><button type="button" className="button-secondary" disabled={busy} onClick={logout}>Cerrar sesión</button></form>}
  {!me?<Link className="pilot-back" href={"/recuperar?role="+role}>Olvidé mi contraseña</Link>:null}
  {error?<p className="notice error" role="alert">{error}</p>:null}
 </section></main>;
 const expectedActor=isStudent?"student:"+(me.studentId??""):"owner";
 return <><main className="pilot-shell" style={access==="verified"?undefined:{display:"none"}} inert={access!=="verified"}><header className="pilot-top"><Brand/><div className="pilot-actions"><span className="pilot-muted">{isStudent?"Estudiante":"Docente"} · {me.username}</span>{!isStudent&&<a className="button-secondary" href="/entrega/crear">Entrega segura</a>}<button className="button-secondary" disabled={busy} onClick={logout}><LogOut size={16}/> Salir</button></div></header>
  {error?<p className="notice error">{error}</p>:null}
  {!isStudent&&previewOpen?<PilotStudentPreview onExit={()=>setPreviewOpen(false)}/>:<>
  <h1 className="pilot-workspace-title">{isStudent?"Tu laboratorio personal":"Expediente de aprendizaje"}</h1>
  <nav aria-label="Secciones de aprendizaje" className="pilot-section-nav"><a href="#goals-heading">Objetivos</a><a href="#practice-evidence">Prácticas y grabaciones</a><a href="#exchange-heading">Conversación</a><a href="#history-heading">Sesiones</a><a href={isStudent?"#report-heading":"#d02-heading"}>{isStudent?"Informe":"Evaluación"}</a></nav>
  <PilotGoalsPanel key={"goals:"+role+":"+me.username} role={role} expectedActor={expectedActor} coverage={isStudent?null:coverage}/>
  <div id="practice-evidence">{isStudent?<Capture key={me.studentId??me.username} studentId={me.studentId} onSaved={()=>load(me)} reportView={studentReport.view} reportChecking={studentReport.checking} reportFailed={studentReport.failed}/>:<section className="pilot-panel"><div className="eyebrow">Docente · Expediente</div><h2>Grabaciones y evidencia</h2><button className="button-secondary" onClick={()=>setPreviewOpen(true)}>Ver como estudiante</button><p>La evidencia oral compartida por el alumno asignado. Las muestras se pueden escuchar sin fabricar puntuaciones o comparaciones.</p><div className="pilot-consent"><span aria-hidden="true" className="abdf-icon" data-glyph="expediente"/><div><strong>Evidencia de aprendizaje</strong><p>El expediente recibe las tomas compartidas. El laboratorio D02 permite revisar evidencia, rúbricas y resultados privados; no se generan diagnósticos sin revisión.</p></div></div></section>}
  <SampleList samples={samples} loading={loading} error={sampleError} onRefresh={()=>void load(me)}/></div>
  
  <PilotExchangePanel key={role+":"+me.username} role={role} expectedActor={expectedActor} samples={samples}/>
  <PilotHistoryPanel key={"history:"+role+":"+me.username} role={role} expectedActor={expectedActor}/>
  {isStudent?<PilotReportPanel key={"report:"+me.username} expectedActor={expectedActor} view={studentReport.view} checking={studentReport.checking} failed={studentReport.failed} onRefresh={studentReport.refresh}/>:<PilotD02Panel key={"d02:"+me.username} onCoverage={setCoverage}/> }
  <PilotProfilePanel key={"profile:"+expectedActor} expectedActor={expectedActor}/>
  <PilotContactPanel key={"contact:"+role+":"+me.username} expectedActor={expectedActor}/>
  </>}
  <footer className="pilot-muted">ABDF Language Lab · Evidencia antes de medición · Acceso privado</footer>
 </main>{access!=="verified"?<main className="login-screen"><section className="login-card"><Brand/><p role="status">{access==="checking"?"Comprobando vigencia de la sesión…":"No se pudo revalidar la sesión. El expediente queda oculto hasta confirmar el acceso."}</p>{access==="unavailable"?<button className="button-primary" disabled={busy} onClick={()=>void revalidateAccess()}>Reintentar verificación</button>:null}<button className="button-secondary" disabled={busy} onClick={()=>void logout()}>Cerrar sesión</button>{error?<p role="alert" className="notice error">{error}</p>:null}</section></main>:null}</>;
}