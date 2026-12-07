"use client";
import {useEffect,useRef,useState} from "react";
import type {Exchange,ExchangeInput} from "@/lib/pilot-drive";
import {conversationState,exchangeReceiptMatches} from "@/lib/pilot-conversation.mjs";
type Role="owner"|"student";
export function PilotConversationPanel({role,expectedActor,expectedStudentId,items,reading,readOnly,disabled,onRefresh}:{role:Role;expectedActor?:string;expectedStudentId?:string;items:Exchange[]|null;reading:boolean;readOnly:boolean;disabled:boolean;onRefresh:(force?:boolean)=>Promise<void>}){
 const [open,setOpen]=useState(false),[text,setText]=useState(""),[busy,setBusy]=useState(false),[pending,setPending]=useState<ExchangeInput|null>(null),[error,setError]=useState("");
 const lock=useRef(false),projection=conversationState(items??[],role);
 const messages=projection.messages as (Extract<Exchange,{kind:"message"}>&{read:boolean})[];
 const unread=projection.unread as string[];
 useEffect(()=>{
  if(readOnly)return;
  const refresh=()=>{if(!lock.current&&document.visibilityState==="visible")void onRefresh();};
  window.addEventListener("focus",refresh);document.addEventListener("visibilitychange",refresh);
  const timer=open?window.setInterval(refresh,30000):null;
  return()=>{if(timer!==null)window.clearInterval(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh);};
 },[readOnly,open,onRefresh]);
 const send=async(input:ExchangeInput)=>{
  if(readOnly||disabled||reading||!expectedStudentId||lock.current)return;
  lock.current=true;setBusy(true);setPending(input);setError("");
  try{const r=await fetch("/api/practice/exchange",{method:"POST",headers:{"Content-Type":"application/json",...(expectedActor?{"x-abdf-expected-actor":expectedActor}:{}),"x-abdf-expected-student":expectedStudentId},cache:"no-store",credentials:"same-origin",body:JSON.stringify({...input,share:true})});const d=await r.json();if(!r.ok)throw Error(d.error||"No se confirmó la publicación.");if(!exchangeReceiptMatches(input,d.item,expectedStudentId))throw Error("No se recibió un comprobante coincidente. Conserva el texto y reintenta.");setPending(null);if(input.kind==="message")setText("");await onRefresh(true);}
  catch(e){setError(e instanceof Error?e.message:"No se confirmó la publicación.");}
  finally{setBusy(false);lock.current=false;}
 };
 return <details className="pilot-sample" onToggle={e=>{const expanded=e.currentTarget.open;setOpen(expanded);if(expanded&&!readOnly&&!lock.current)void onRefresh();}}><summary>Conversación privada {items===null?(reading?"· consultando":"· sin confirmar"):unread.length>0?"· "+unread.length+" sin leer":""}</summary>
 <p className="pilot-muted">Solo el estudiante y su docente asignado. Actualización al abrir, volver a la pestaña y cada 30 segundos mientras esté abierta y visible.</p>
 <div aria-label="Historial de conversación" aria-busy={reading}>{items===null?<p role="status">{reading?"Consultando conversación…":"No se pudo confirmar el historial. Actualiza la conversación."}</p>:messages.length?messages.map(m=><article key={m.id} className="pilot-sample"><div className="pilot-panel-head"><strong>{m.sender===role?"Tú":m.sender==="owner"?"Docente":"Estudiante"}</strong><span className="pilot-muted">{new Date(m.createdAt).toLocaleString("es-MX")}</span></div><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{m.text}</p><span className="pilot-muted">{m.read?"Leído":m.sender===role?"Enviado":"Sin leer"}</span></article>):<p>No hay mensajes todavía.</p>}</div>
 {items?.filter(x=>x.kind==="plan-decision").map(x=><article className="pilot-sample" key={x.id}><strong>{x.decision==="agree"?"Estudiante: acuerdo con el plan":"Estudiante: propone revisar el plan"}</strong><p>{x.note}</p><span className="pilot-muted">{new Date(x.createdAt).toLocaleString("es-MX")}</span></article>)}
 {!readOnly?<><form className="pilot-exchange-form" onSubmit={e=>{e.preventDefault();if(text.trim()&&!pending)void send({kind:"message",requestId:crypto.randomUUID(),sampleId:null,sender:role,text:text.trim()});}}>
 <label>Mensaje<textarea value={text} onChange={e=>setText(e.target.value)} maxLength={2000} required disabled={disabled||busy||!!pending}/></label><button className="button-primary" disabled={disabled||reading||busy||!!pending||!text.trim()}>Enviar al {role==="owner"?"estudiante":"docente"}</button></form>
 {unread.length?<button className="button-secondary" disabled={disabled||reading||busy||!!pending} onClick={()=>void send({kind:"read-receipt",requestId:crypto.randomUUID(),sampleId:null,reader:role,messageIds:unread.slice(0,50)})}>Marcar {Math.min(unread.length,50)} mensajes recibidos como leídos</button>:null}
 {pending&&!busy?<button className="button-secondary" disabled={disabled||reading} onClick={()=>void send(pending)}>Reintentar misma operación</button>:null}<button className="button-secondary" disabled={busy||reading} onClick={()=>void onRefresh(true)}>Actualizar conversación</button>{error?<p role="alert" className="notice error">{error}</p>:null}</>:<p className="pilot-muted">Solo consulta; no se envían mensajes ni se registran lecturas.</p>}
 </details>;
}
