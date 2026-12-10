"use client";
import {useRef,useState} from "react";
import type {PublishedPlanDecision,ExchangeInput} from "@/lib/pilot-drive";
import type {StudentReportView} from "./PilotReportPanel";
import {exchangeReceiptMatches,exchangeStudentIdOK} from "@/lib/pilot-conversation.mjs";
export function PilotPlanDecision({planId,expectedActor,current,readOnly,checking,writable,onRefresh}:{planId:string;expectedActor?:string;current:PublishedPlanDecision|null;readOnly:boolean;checking:boolean;writable:boolean;onRefresh?:(force?:boolean)=>Promise<StudentReportView|null>}){
 const [note,setNote]=useState(""),[choice,setChoice]=useState<"agree"|"request-change">("agree"),[busy,setBusy]=useState(false),[pending,setPending]=useState<Extract<ExchangeInput,{kind:"plan-decision"}>|null>(null),[error,setError]=useState("");
 const lock=useRef(false),studentScope=expectedActor?.startsWith("student:")?expectedActor.slice(8):null;
 const send=async(input:Extract<ExchangeInput,{kind:"plan-decision"}>)=>{
  if(readOnly||checking||!writable||!onRefresh||!studentScope||!exchangeStudentIdOK(studentScope)||lock.current)return;lock.current=true;setBusy(true);setPending(input);setError("");
  try{const r=await fetch("/api/practice/exchange",{method:"POST",cache:"no-store",credentials:"same-origin",headers:{"Content-Type":"application/json",...(expectedActor?{"x-abdf-expected-actor":expectedActor}:{}),"x-abdf-expected-student":studentScope},body:JSON.stringify({...input,share:true})});const d=await r.json();if(!r.ok)throw Error(d.error||"No se confirmó la decisión.");if(!exchangeReceiptMatches(input,d.item,studentScope))throw Error("No se recibió un comprobante coincidente. Conserva el comentario y reintenta.");setPending(null);setNote("");window.dispatchEvent(new Event("abdf-exchange-updated"));if(!await onRefresh(true))setError("Registro confirmado. Actualiza el informe para recuperar la decisión vigente.");}
  catch(e){setError(e instanceof Error?e.message:"No se confirmó la decisión.");}
  finally{lock.current=false;setBusy(false);}
 };
 return <section className="pilot-sample"><h4>Acuerdo de práctica</h4><p>{checking?"Acuerdo sin revalidar.":current?current.decision==="agree"?"Plan acordado.":"Has solicitado revisar el plan.":"Propuesta docente pendiente de tu decisión."}</p>{current?.note?<p>{current.note}</p>:null}{!readOnly&&!checking&&!writable?<p role="status" className="notice">Puedes consultar el acuerdo; el registro está temporalmente pausado.</p>:null}
 {!readOnly?<form className="pilot-exchange-form" onSubmit={e=>{e.preventDefault();if(writable&&!checking&&!pending)void send({kind:"plan-decision",requestId:crypto.randomUUID(),sampleId:null,planId,baseDecisionId:current?.id??null,decision:choice,note:note.trim()});}}><label>Decisión<select value={choice} onChange={e=>setChoice(e.target.value as typeof choice)} disabled={busy||checking||!!pending||!writable}><option value="agree">Estoy de acuerdo con la práctica</option><option value="request-change">Quiero ajustar la propuesta</option></select></label><label>Comentario {choice==="request-change"?"(necesario)":"(opcional)"}<textarea value={note} onChange={e=>setNote(e.target.value)} maxLength={1200} required={choice==="request-change"} minLength={choice==="request-change"?3:0} disabled={busy||checking||!!pending||!writable}/></label><button className="button-primary" disabled={busy||checking||!!pending||!writable||choice==="request-change"&&note.trim().length<3}>Compartir mi decisión</button></form>:<p className="pilot-muted">Vista de consulta; no se registra un acuerdo en nombre del estudiante.</p>}
 {!readOnly?<button className="button-secondary" disabled={busy||checking} onClick={()=>{setError("");void onRefresh?.(true);}}>Actualizar acuerdo</button>:null}
 {pending&&!busy?<button className="button-secondary" disabled={checking||!writable} onClick={()=>void send(pending)}>Reintentar misma decisión</button>:null}{error?<p role="alert" className="notice error">{error}</p>:null}
 </section>;
}
