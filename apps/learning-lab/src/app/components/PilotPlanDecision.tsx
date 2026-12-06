"use client";
import {useEffect,useRef,useState} from "react";
import type {Exchange,ExchangeInput} from "@/lib/pilot-drive";
import {currentPlanDecision} from "@/lib/pilot-conversation.mjs";
export function PilotPlanDecision({planId,previewItems}:{planId:string;previewItems?:Exchange[]}){
 const readOnly=previewItems!==undefined,[items,setItems]=useState<Exchange[]|null>(previewItems??null),[note,setNote]=useState(""),[choice,setChoice]=useState<"agree"|"request-change">("agree"),[busy,setBusy]=useState(false),[pending,setPending]=useState<Extract<ExchangeInput,{kind:"plan-decision"}>|null>(null),[error,setError]=useState("");
 const lock=useRef(false);
 const load=async()=>{const r=await fetch("/api/practice/exchange",{cache:"no-store",credentials:"same-origin"});const d=await r.json();if(!r.ok||d.role!=="student")throw Error("No se confirmó la decisión vigente.");return d.items as Exchange[];};
 useEffect(()=>{if(readOnly)return;let live=true;load().then(x=>{if(live)setItems(x);}).catch(e=>{if(live)setError(e.message);});return()=>{live=false};},[readOnly,planId]);
 const current=(items?currentPlanDecision(items,planId):null) as Extract<Exchange,{kind:"plan-decision"}>|null;
 const send=async(input:Extract<ExchangeInput,{kind:"plan-decision"}>)=>{
  if(readOnly||lock.current)return;lock.current=true;setBusy(true);setPending(input);setError("");
  try{const r=await fetch("/api/practice/exchange",{method:"POST",cache:"no-store",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({...input,share:true})});const d=await r.json();if(!r.ok||d.item?.requestId!==input.requestId)throw Error(d.error||"No se confirmó la decisión.");setItems(await load());setPending(null);setNote("");window.dispatchEvent(new Event("abdf-exchange-updated"));}
  catch(e){setError(e instanceof Error?e.message:"No se confirmó la decisión.");}
  finally{lock.current=false;setBusy(false);}
 };
 return <section className="pilot-sample"><h4>Acuerdo de práctica</h4><p>{current?current.decision==="agree"?"Plan acordado.":"Has solicitado revisar el plan.":items?"Propuesta docente pendiente de tu decisión.":"Consultando acuerdo…"}</p>{current?.note?<p>{current.note}</p>:null}
 {!readOnly?<form className="pilot-exchange-form" onSubmit={e=>{e.preventDefault();if(items&&!pending)void send({kind:"plan-decision",requestId:crypto.randomUUID(),sampleId:null,planId,baseDecisionId:current?.id??null,decision:choice,note:note.trim()});}}><label>Decisión<select value={choice} onChange={e=>setChoice(e.target.value as typeof choice)} disabled={busy||!!pending||!items}><option value="agree">Estoy de acuerdo con la práctica</option><option value="request-change">Quiero ajustar la propuesta</option></select></label><label>Comentario {choice==="request-change"?"(necesario)":"(opcional)"}<textarea value={note} onChange={e=>setNote(e.target.value)} maxLength={1200} required={choice==="request-change"} minLength={choice==="request-change"?3:0} disabled={busy||!!pending||!items}/></label><button className="button-primary" disabled={busy||!!pending||!items||choice==="request-change"&&note.trim().length<3}>Compartir mi decisión</button></form>:<p className="pilot-muted">Vista de consulta; no se registra un acuerdo en nombre del estudiante.</p>}
 {pending&&!busy?<button className="button-secondary" onClick={()=>void send(pending)}>Reintentar misma decisión</button>:null}{error?<p role="alert" className="notice error">{error}</p>:null}
 </section>;
}
