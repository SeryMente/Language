"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import type {Exchange,ExchangeInput,HistorySession,HistoricalFeedbackSource} from "@/lib/pilot-drive";
import {RefreshCw,CheckCircle2} from "lucide-react";
import {PilotConversationPanel} from "./PilotConversationPanel";
import {PilotVocabularyPanel} from "./PilotVocabularyPanel";
import {practiceTaskLabel,QUESTION_TASK} from "@/lib/pilot-practice-task";
import {exchangeReceiptMatches,exchangeStudentIdOK} from "@/lib/pilot-conversation.mjs";
type Role="owner"|"student";
type Sample={id:string;createdAt:string;task:string};
const seconds=(v:string)=>v.trim()===""?NaN:Math.round(Number(v)*1000);
const clock=(v:number)=>{const s=Math.floor(v/1000);return Math.floor(s/60)+":"+String(s%60).padStart(2,"0")+"."+String(v%1000).padStart(3,"0");};
const speakerLabel={student:"Estudiante (identificado por docente)",teacher:"Docente",unknown:"Hablante sin identificar"};
async function call<T>(expectedActor:string|undefined,init?:RequestInit,expectedStudentId?:string):Promise<T>{
 const headers=new Headers(init?.headers);if(expectedActor)headers.set("x-abdf-expected-actor",expectedActor);if(expectedStudentId)headers.set("x-abdf-expected-student",expectedStudentId);
 const r=await fetch("/api/practice/exchange",{...init,headers,cache:"no-store",credentials:"same-origin"});
 const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(typeof d.error==="string"?d.error:"No se confirmó el intercambio.");return d;
}
export function PilotExchangePanel({role,expectedActor,samples,previewItems,historyAudioURL}:{role:Role;expectedActor?:string;samples:Sample[]|null;previewItems?:Exchange[];historyAudioURL?:(id:string)=>string}){
 const owner=role==="owner",readOnly=previewItems!==undefined;
 const [writable,setWritable]=useState(false),[studentScope,setStudentScope]=useState<string|null>(null);
 const scopeRef=useRef<string|null>(null);
 const [items,setItems]=useState<Exchange[]|null>(previewItems??null),[reading,setReading]=useState(!readOnly),[saving,setSaving]=useState(false);
 const [error,setError]=useState(""),[notice,setNotice]=useState(""),[readError,setReadError]=useState("");
 const [sample,setSample]=useState(""),[word,setWord]=useState(""),[context,setContext]=useState(""),[observation,setObservation]=useState(""),[nextStep,setNextStep]=useState(""),[action,setAction]=useState<"continue"|"more-evidence">("continue"),[share,setShare]=useState(false);
 const [pending,setPending]=useState<ExchangeInput|null>(null);
 const [histories,setHistories]=useState<HistorySession[]>([]),[historyError,setHistoryError]=useState("");
 const [start,setStart]=useState(""),[end,setEnd]=useState(""),[speaker,setSpeaker]=useState<HistoricalFeedbackSource["speaker"]>("unknown"),[listened,setListened]=useState(false);
 const originals=histories.flatMap(h=>h.assets.filter(a=>a.slot!=="playback").map(a=>({session:h,asset:a})));
 const selected=owner?originals.find(x=>x.asset.id===sample):undefined;
 const historicalValid=!!selected&&listened&&Number.isSafeInteger(seconds(start))&&Number.isSafeInteger(seconds(end))&&seconds(start)>=0&&seconds(end)>seconds(start)&&seconds(end)<=selected.asset.durationMs;
 const chosenAction=selected&&speaker!=="student"?"more-evidence":action;
 const chooseSample=(v:string)=>{setSample(v);setStart("");setEnd("");setSpeaker("unknown");setListened(false);};
 const lock=useRef(false),epoch=useRef(0),historyEpoch=useRef(0),readingRef=useRef(false);
 // Chat polling must not reload historical audio metadata. The two reads are
 // independent; a delayed reply cannot replace a newer verified snapshot.
 const loadMessages=useCallback(async(force=false)=>{
  if(readOnly||readingRef.current&&!force)return;
  const e=++epoch.current;readingRef.current=true;setReading(true);setReadError("");
  try{
   const m=await call<{role:Role;studentId:string;items:Exchange[];writeMode?:string}>(expectedActor,undefined,scopeRef.current??undefined);
   if(m.role!==role||!exchangeStudentIdOK(m.studentId)||role==="student"&&expectedActor!=="student:"+m.studentId||scopeRef.current!==null&&scopeRef.current!==m.studentId||!Array.isArray(m.items)||m.items.some(v=>v.studentId!==m.studentId))throw Error("Intercambio de rol o expediente incorrecto.");
   if(e===epoch.current){scopeRef.current=m.studentId;setStudentScope(m.studentId);setItems(m.items);setWritable(m.writeMode==="atomic-v2");}
  }catch{
   if(e===epoch.current){setItems(null);setWritable(false);setReadError("No se pudo recuperar el intercambio del rol activo.");}
  }finally{if(e===epoch.current){readingRef.current=false;setReading(false);}}
 },[role,readOnly,expectedActor]);
 const loadHistory=useCallback(async()=>{
  if(readOnly||role!=="owner")return;
  const e=++historyEpoch.current;
  try{
   const r=await fetch("/api/history",{headers:expectedActor?{"x-abdf-expected-actor":expectedActor}:{},cache:"no-store",credentials:"same-origin"});
   if(!r.ok)throw Error("No se confirmó el catálogo histórico.");
   const d=await r.json() as {role:Role;sessions:HistorySession[]};
   if(d.role!==role||!Array.isArray(d.sessions))throw Error("Catálogo histórico incorrecto.");
   if(e===historyEpoch.current){setHistories(d.sessions);setHistoryError("");}
  }catch{if(e===historyEpoch.current){setHistories([]);setHistoryError("No se pudieron cargar los originales históricos. Puedes seguir usando las prácticas autónomas.");}}
 },[role,readOnly,expectedActor]);
 const load=useCallback(async()=>{await Promise.all([loadMessages(true),loadHistory()]);},[loadMessages,loadHistory]);
 useEffect(()=>{let live=true;void Promise.resolve().then(()=>{if(live)return load();});return()=>{live=false;epoch.current++;historyEpoch.current++;readingRef.current=false;};},[load]);
 useEffect(()=>{const refresh=()=>void loadMessages(true),history=()=>void loadHistory();window.addEventListener("abdf-exchange-updated",refresh);if(owner)window.addEventListener("abdf-history-updated",history);return()=>{window.removeEventListener("abdf-exchange-updated",refresh);if(owner)window.removeEventListener("abdf-history-updated",history);};},[owner,loadMessages,loadHistory]);
 const valid=!readOnly&&!reading&&writable&&!!studentScope&&share&&(owner?(selected?historicalValid:!!samples?.some(s=>s.id===sample))&&!!observation.trim()&&!!nextStep.trim():!!word.trim());
 const send=async()=>{
  if(readOnly||reading||!writable||!studentScope||lock.current||(!pending&&!valid))return;
  const requestId=crypto.randomUUID();
  const input:ExchangeInput=pending||(owner?(selected?{kind:"history-feedback",requestId,sampleId:selected.asset.id,history:{sessionId:selected.session.id,sequence:selected.session.sequence,sha256:selected.asset.sha256,startMs:seconds(start),endMs:seconds(end),speaker,attribution:speaker==="unknown"?"unresolved":"teacher-listened"},reviewed:true,observation:observation.trim(),nextStep:nextStep.trim(),action:chosenAction}:{kind:"feedback",requestId,sampleId:sample,observation:observation.trim(),nextStep:nextStep.trim(),action}):{kind:"word",requestId,sampleId:sample||null,word:word.trim(),context:context.trim()});
  lock.current=true;setPending(input);setSaving(true);setError("");setNotice("");
  try{
   const r=await call<{item:Exchange}>(expectedActor,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...input,share:true})},studentScope);
   if(!exchangeReceiptMatches(input,r.item,studentScope))throw new Error("No se recibió un comprobante coincidente. Conserva el texto y reintenta.");
   setPending(null);chooseSample("");setWord("");setContext("");setObservation("");setNextStep("");setShare(false);setNotice(owner?"Devolución publicada y recuperada.":"Palabra compartida y recuperada.");await loadMessages(true);
  }catch(e){setError(e instanceof Error?e.message:"No se confirmó. Reintenta la misma publicación.");}
  finally{setSaving(false);lock.current=false;}
 };
 const disabled=readOnly||saving||!!pending||!writable;
 const linked=(id:string|null)=>{const s=samples?.find(x=>x.id===id);return s?practiceTaskLabel(s.task)+" · "+new Date(s.createdAt).toLocaleString("es-MX"):id?"Muestra vinculada":"Sin muestra vinculada";};
 return <section className="pilot-panel" aria-labelledby="exchange-heading">
  <div className="pilot-panel-head"><div><span className="eyebrow">Intercambio privado</span><h2 id="exchange-heading">{owner?"Devolución y vocabulario":"La palabra que te hizo falta"}</h2><p>{owner?"Escucha la evidencia antes de publicar tu comentario.":"Si una palabra te llegó en inglés, anótala. No hace falta inventar una dificultad."}</p></div><button className="button-secondary" disabled={readOnly||reading||saving} onClick={()=>void load()}><RefreshCw size={16}/> Actualizar</button></div>
  {!readOnly&&items&&!reading&&!writable?<p role="status" className="notice">Historial disponible para consulta. Los envíos están temporalmente pausados; vuelve a actualizar.</p>:null}
  <form className="pilot-exchange-form" onChangeCapture={e=>{if(!(e.target instanceof HTMLInputElement&&e.target.name==="exchangeShare"))setShare(false);}} onSubmit={e=>{e.preventDefault();void send();}}>
   <div className="field"><label htmlFor="exchange-sample">{owner?"Muestra escuchada (obligatoria)":"Relacionar con una muestra (opcional)"}</label><select id="exchange-sample" disabled={disabled} value={sample} onChange={e=>chooseSample(e.target.value)} required={owner}><option value="">{owner?"Selecciona la evidencia":"Sin vincular"}</option><optgroup label="Prácticas autónomas y dudas">{samples?.map(s=><option key={s.id} value={s.id}>{practiceTaskLabel(s.task)} · {new Date(s.createdAt).toLocaleString("es-MX")}</option>)}</optgroup>{owner&&originals.length?<optgroup label="Sesiones formales · originales">{originals.map(x=><option key={x.asset.id} value={x.asset.id}>Sesión {x.session.sequence} · {x.asset.slot==="original-1"?"Original / parte 1":"Parte 2"} · {x.session.title}</option>)}</optgroup>:null}</select></div>
   {historyError&&owner?<p className="notice" role="status">{historyError}</p>:null}
   {selected?<div className="pilot-panel"><p>Escucha el original y delimita el fragmento. Duración del original: {clock(selected.asset.durationMs)}. Las sesiones formales no acreditan por sí mismas una producción autónoma ni una puntuación.</p>
    <audio controls preload="none" src={"/api/history/audio/"+encodeURIComponent(selected.asset.id)} aria-label="Escuchar original para revisión"/>
    <div className="field"><label htmlFor="exchange-start">Inicio del fragmento (segundos)</label><input id="exchange-start" type="number" min={0} step="0.001" max={selected.asset.durationMs/1000} disabled={disabled} required value={start} onChange={e=>{setStart(e.target.value);setListened(false);}}/></div>
    <div className="field"><label htmlFor="exchange-end">Fin del fragmento (segundos)</label><input id="exchange-end" type="number" min={0} step="0.001" max={selected.asset.durationMs/1000} disabled={disabled} required value={end} onChange={e=>{setEnd(e.target.value);setListened(false);}}/></div>
    <div className="field"><label htmlFor="exchange-speaker">Hablante del fragmento</label><select id="exchange-speaker" disabled={disabled} value={speaker} onChange={e=>{setSpeaker(e.target.value as HistoricalFeedbackSource["speaker"]);setListened(false);}}><option value="unknown">No identificado</option><option value="student">Estudiante identificado por escucha docente</option><option value="teacher">Docente identificado por escucha</option></select></div>
    {speaker!=="student"?<p className="pilot-muted">Sin atribución al estudiante: únicamente solicita más evidencia, sin adjudicar una dificultad individual.</p>:null}
    <label className="pilot-check"><input id="exchange-reviewed" type="checkbox" disabled={disabled} checked={listened} onChange={e=>setListened(e.target.checked)}/> Escuché el intervalo indicado del original y revisé la atribución; el comentario refleja lo observado.</label>
   </div>:null}
   {owner?<><div className="field"><label htmlFor="exchange-observation">Comentario sobre lo que escuchaste</label><textarea id="exchange-observation" disabled={disabled} value={observation} onChange={e=>{setObservation(e.target.value);if(selected)setListened(false);}} maxLength={1800} required/></div><div className="field"><label htmlFor="exchange-action">Siguiente decisión</label><select id="exchange-action" disabled={disabled||!!selected&&speaker!=="student"} value={chosenAction} onChange={e=>setAction(e.target.value as "continue"|"more-evidence")}><option value="continue">Acordar siguiente práctica</option><option value="more-evidence">Solicitar más evidencia</option></select></div><div className="field"><label htmlFor="exchange-next">Próximo paso concreto</label><textarea id="exchange-next" disabled={disabled} value={nextStep} onChange={e=>setNextStep(e.target.value)} maxLength={600} required/></div></>:<><div className="field"><label htmlFor="exchange-word">Palabra o expresión (español o inglés)</label><input id="exchange-word" disabled={disabled} value={word} onChange={e=>setWord(e.target.value)} maxLength={120} required/></div><div className="field"><label htmlFor="exchange-context">¿Qué querías decir? (opcional)</label><textarea id="exchange-context" disabled={disabled} value={context} onChange={e=>setContext(e.target.value)} maxLength={500}/></div></>}
   <label className="pilot-check"><input name="exchangeShare" type="checkbox" disabled={disabled} checked={share} onChange={e=>setShare(e.target.checked)}/>{owner?"Confirmo que quiero publicar este comentario para el estudiante.":"Quiero compartir esta palabra y su contexto con mi docente."}</label>
   <div className="pilot-actions"><button className="button-primary" disabled={readOnly||reading||saving||!writable||(!pending&&!valid)}><span aria-hidden="true" className="abdf-icon" data-glyph="mensajes"/>{saving?"Comprobando…":pending?"Reintentar misma publicación":owner?"Publicar devolución":"Compartir palabra"}</button></div>
  </form>
  {pending&&!saving?<p className="pilot-muted">Se conserva el mismo identificador para evitar publicaciones repetidas. No edites el texto hasta confirmar el resultado.</p>:null}
  {error?<p role="alert" className="notice error">{error}</p>:null}{notice?<p role="status" className="notice success"><CheckCircle2 size={17}/> {notice}</p>:null}
  {reading?<p role="status">Consultando mensajes compartidos…</p>:null}{readError?<p className="notice error" role="alert">{readError}</p>:null}
  {items?.length===0&&!reading?<p className="notice">Todavía no hay palabras ni devoluciones compartidas.</p>:null}
  <PilotVocabularyPanel owner={owner} readOnly={readOnly} expectedActor={expectedActor} studentId={studentScope} items={previewItems??items} disabled={saving||!!pending||!writable} reading={reading} onRefresh={loadMessages}/>
  <PilotConversationPanel role={role} expectedActor={expectedActor} expectedStudentId={studentScope??undefined} items={previewItems??items} reading={reading} readOnly={readOnly} disabled={saving||!!pending||!writable} onRefresh={loadMessages}/>
  {items?.filter(x=>x.kind==="word"||x.kind==="feedback"||x.kind==="history-feedback").map(x=><article className="pilot-sample pilot-exchange-item" key={x.id}><div className="pilot-panel-head"><strong>{x.kind==="word"?<><span aria-hidden="true" className="abdf-icon" data-glyph="vocabulario"/> Palabra del estudiante</>:<><span aria-hidden="true" className="abdf-icon" data-glyph="mensajes"/> {x.kind==="feedback"&&samples?.some(s=>s.id===x.sampleId&&s.task===QUESTION_TASK)?"Respuesta a tu duda":"Devolución del docente"}</>}</strong><span className="pilot-muted">{new Date(x.createdAt).toLocaleString("es-MX")}</span></div>{x.kind==="word"?<><h3>{x.word}</h3>{x.context?<p>{x.context}</p>:null}</>:<><p>{x.observation}</p><strong>{x.action==="more-evidence"?"Más evidencia":"Siguiente práctica"}</strong><p>{x.nextStep}</p></>}{x.kind==="history-feedback"?<><p className="pilot-muted">Sesión formal {x.history.sequence} · {clock(x.history.startMs)}–{clock(x.history.endMs)} · {speakerLabel[x.history.speaker]} · revisión docente, sin puntuación automática.</p><audio controls preload="none" src={(historyAudioURL?historyAudioURL(x.sampleId):"/api/history/audio/"+encodeURIComponent(x.sampleId))+"#t="+x.history.startMs/1000+","+x.history.endMs/1000} aria-label={"Original vinculado, sesión "+x.history.sequence}/><details><summary>Procedencia del fragmento</summary><code className="pilot-hash">{x.history.sha256}</code><p>Intervalo relativo al original; no al combinado.</p></details></>:<p className="pilot-muted">{linked(x.sampleId)}</p>}</article>)}
 </section>;
}
