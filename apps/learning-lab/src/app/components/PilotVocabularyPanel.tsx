"use client";
import {useRef,useState} from "react";
import type {Exchange,ExchangeInput} from "@/lib/pilot-drive";
import {exchangeReceiptMatches} from "@/lib/pilot-conversation.mjs";
type Entry=Extract<Exchange,{kind:"vocabulary-entry"}>;
type Input=Extract<ExchangeInput,{kind:"vocabulary-entry"}>;
export function PilotVocabularyPanel({owner,readOnly,expectedActor,studentId,items,disabled,reading,onRefresh}:{owner:boolean;readOnly:boolean;expectedActor?:string;studentId:string|null;items:Exchange[]|null;disabled:boolean;reading:boolean;onRefresh:(force?:boolean)=>Promise<void>}){
 const [term,setTerm]=useState(""),[note,setNote]=useState(""),[source,setSource]=useState(""),[share,setShare]=useState(false),[busy,setBusy]=useState(false),[pending,setPending]=useState<Input|null>(null),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const lock=useRef(false);
 const entries=(items??[]).filter((x):x is Entry=>x.kind==="vocabulary-entry"),words=(items??[]).filter(x=>x.kind==="word");
 const submit=async()=>{
  if(!owner||readOnly||disabled||reading||lock.current||!studentId||items===null||(!pending&&(!share||!term.trim()||source&&!words.some(x=>x.id===source))))return;
  const input:Input=pending??{kind:"vocabulary-entry",requestId:crypto.randomUUID(),sampleId:null,author:"owner",term:term.trim(),note:note.trim(),sourceWordId:source||null};
  lock.current=true;setBusy(true);setPending(input);setError("");setNotice("");
  try{
   const r=await fetch("/api/practice/exchange",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json","x-abdf-expected-actor":expectedActor??"owner","x-abdf-expected-student":studentId},body:JSON.stringify({...input,share:true})});
   const data=await r.json();if(!r.ok)throw Error(data.error||"No se confirmó el alta.");
   if(!exchangeReceiptMatches(input,data.item,studentId))throw Error("No se recibió un comprobante coincidente. Conserva el texto y reintenta.");
   setPending(null);setTerm("");setNote("");setSource("");setShare(false);setNotice("Vocabulario publicado y recuperado.");await onRefresh(true);
  }catch(e){setError(e instanceof Error?e.message:"No se confirmó el alta. Conserva el texto y reintenta.");}
  finally{lock.current=false;setBusy(false);}
 };
 const frozen=disabled||busy||!!pending||reading;
 return <div className="pilot-sample" aria-label="Lista individual de vocabulario">
  <h3>Vocabulario de trabajo</h3>
  <p className="pilot-muted">Expresiones en español seleccionadas para este expediente. Las palabras compartidas por el estudiante son insumos, no dificultades diagnosticadas ni entradas aprobadas automáticamente.</p>
  {items===null?<p role="status">{reading?"Consultando lista.":"No se pudo confirmar la lista. Actualiza el intercambio."}</p>:entries.length?<ul>{entries.map(x=><li key={x.id}><strong>{x.term}</strong>{x.note?<p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{x.note}</p>:null}<p className="pilot-muted">Docente · {new Date(x.createdAt).toLocaleString("es-MX")}{x.sourceWordId?" · A partir de una palabra compartida por el alumno":" · Alta manual"}</p></li>)}</ul>:<p>No hay vocabulario de trabajo publicado todavía.</p>}
  {owner&&!readOnly?<form className="pilot-exchange-form" onSubmit={e=>{e.preventDefault();void submit();}}>
   <div className="field"><label htmlFor="vocab-source">Palabra compartida de origen (opcional)</label><select id="vocab-source" value={source} disabled={frozen} onChange={e=>{setSource(e.target.value);setShare(false);}}><option value="">Alta manual sin palabra previa</option>{words.map(x=><option key={x.id} value={x.id}>{x.word} · {new Date(x.createdAt).toLocaleDateString("es-MX")}</option>)}</select></div>
   <div className="field"><label htmlFor="vocab-term">Palabra o expresión en español</label><input id="vocab-term" value={term} onChange={e=>{setTerm(e.target.value);setShare(false);}} maxLength={120} required disabled={frozen}/></div>
   <div className="field"><label htmlFor="vocab-note">Contexto o indicación (opcional)</label><textarea id="vocab-note" value={note} onChange={e=>{setNote(e.target.value);setShare(false);}} maxLength={500} disabled={frozen}/></div>
   <label className="pilot-check"><input name="vocabShare" type="checkbox" checked={share} onChange={e=>setShare(e.target.checked)} disabled={frozen}/> Confirmo publicar esta entrada para el estudiante asignado.</label>
   <button className="button-secondary" disabled={disabled||busy||reading||!studentId||items===null||(!pending&&(!share||!term.trim()))}>{busy?"Comprobando…":pending?"Reintentar alta de vocabulario":"Añadir a vocabulario"}</button>
   {pending&&!busy?<p className="pilot-muted">Reintenta el mismo registro hasta recuperar el comprobante exacto.</p>:null}
  </form>:null}
  {error?<p role="alert" className="notice error">{error}</p>:null}{notice?<p role="status" className="notice success">{notice}</p>:null}
 </div>;
}
