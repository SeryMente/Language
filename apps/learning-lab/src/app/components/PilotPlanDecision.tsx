"use client";
import {useEffect,useRef,useState} from "react";
import type {Exchange,ExchangeInput} from "@/lib/pilot-drive";
import {currentPlanDecision} from "@/lib/pilot-conversation.mjs";
export function PilotPlanDecision({planId,previewItems,checking=false}:{planId:string;previewItems?:Exchange[];checking?:boolean}){
 const readOnly=previewItems!==undefined,[items,setItems]=useState<Exchange[]|null>(previewItems??null),[note,setNote]=useState(""),[choice,setChoice]=useState<"agree"|"request-change">("agree"),[busy,setBusy]=useState(false),[pending,setPending]=useState<Extract<ExchangeInput,{kind:"plan-decision"}>|null>(null),[error,setError]=useState("");
 const lock=useRef(false),[writable,setWritable]=useState(false);
 const load=async()=>{const r=await fetch("/api/practice/exchange",{cache:"no-store",credentials:"same-origin"});const d=await r.json();if(!r.ok||d.role!=="student")throw Error("No se confirmó la decisión vigente.");return{items:d.items as Exchange[],writable:d.writeMode==="atomic-v2"};};
 useEffect(()=>{if(readOnly)return;let live=true;load().then(x=>{if(live){setItems(x.items);setWritable(x.writable);}}).catch(e=>{if(live)setError(e.message);});return()=>{live=false};},[readOnly,planId]);
 const current=(items?currentPlanDecision(items,planId):null) as Extract<Exchange,{kind:"plan-decision"}>|null;
 const send=async(input:Extract<ExchangeInput,{kind:"plan-decision"}>)=>{
  if(readOnly||checking||(!writable&&!pending)||lock.current)return;lock.current=true;setBusy(true);setPending(input);setError("");
  try{const r=await fetch("/api/practice/exchange",{method:"POST",cache:"no-store",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({...input,share:true})});const d=await r.json();if(!r.ok||d.item?.requestId!==input.requestId)throw Error(d.error||"No se confirmó la decisión.");const latest=await load();setItems(latest.items);setWritable(latest.writable);setPending(null);setNote("");window.dispatchEvent(new Event("abdf-exchange-updated"));}
  catch(e){setError(e instanceof Error?e.message:"No se confirmó la decisión.");}
  finally{lock.current=false;setBusy(false);}
 };
 return <section className="pilot-sample"><h4>Acuerdo de práctica</h4><p>{current?current.decision==="agree"?"Plan acordado.":"Has solicitado revisar el plan.":items?"Propuesta docente pendiente de tu decisión.":"Consultando acuerdo…"}</p>{current?.note?<p>{current.note}</p>:null}{!readOnly&&items&&!writable?<p role="status" className="notice">Puedes consultar el acuerdo; el registro está temporalmente pausado.</p>:null}
 {!readOnly?<form className="pilot-exchange-form" onSubmit={e=>{e.preventDefault();if(items&&writable&&!checking&&!pending)void send({kind:"plan-decision",requestId:crypto.randomUUID(),sampleId:null,planId,baseDecisionId:current?.id??null,decision:choice,note:note.trim()});}}><label>Decisión<select value={choice} onChange={e=>setChoice(e.target.value as typeof choice)} disabled={busy||checking||!!pending||!items||!writable}><option value="agree">Estoy de acuerdo con la práctica</option><option value="request-change">Quiero ajustar la propuesta</option></select></label><label>Comentario {choice==="request-change"?"(necesario)":"(opcional)"}<textarea value={note} onChange={e=>setNote(e.target.value)} maxLength={1200} required={choice==="request-change"} minLength={choice==="request-change"?3:0} disabled={busy||checking||!!pending||!items||!writable}/></label><button className="button-primary" disabled={busy||checking||!!pending||!items||!writable||choice==="request-change"&&note.trim().length<3}>Compartir mi decisión</button></form>:<p className="pilot-muted">Vista de consulta; no se registra un acuerdo en nombre del estudiante.</p>}
 {!readOnly?<button className="button-secondary" disabled={busy||checking} onClick={()=>{void load().then(x=>{setItems(x.items);setWritable(x.writable);setError("");}).catch(e=>{setWritable(false);setError(e instanceof Error?e.message:"No se confirmó el acuerdo.");});}}>Actualizar acuerdo</button>:null}
 {pending&&!busy?<button className="button-secondary" disabled={checking} onClick={()=>void send(pending)}>Reintentar misma decisión</button>:null}{error?<p role="alert" className="notice error">{error}</p>:null}
 </section>;
}
