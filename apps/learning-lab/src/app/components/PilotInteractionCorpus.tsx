"use client";
import {useRef,useState} from "react";
type Disposition="production"|"administrative"|"reference"|"insufficient";
type Review={id:string;createdAt:string;request:{reason:string};payload:{disposition:Disposition;start:number|null;end:number|null;occurredDate:string|null};available:boolean};
type Candidate={sourceId:string;field:string;sourceSha256:string;sourceKind:string;ingestedAt:string;sampleId:string|null;text:string;review:Review|null;status:string;excerpt:string|null};
export type InteractionCorpus={rows:Candidate[];excluded:{sourceId:string;field:string|null;reason:string}[];history:{id:string;createdAt:string;request:Record<string,unknown>;payload:Record<string,unknown>;available:boolean}[];missing:{sourceId:string;field:string;reviewId:string;reason:string}[];accepted:{sourceId:string;field:string;reviewId:string;text:string}[]};
const labels:Record<string,string>={production:"Producción del estudiante",administrative:"Contenido administrativo",reference:"Referencia o cita ajena",insufficient:"Evidencia insuficiente",pending:"Pendiente de revisión","source-conflict":"Original no confirmado"};
const fieldLabel:Record<string,string>={text:"Mensaje del estudiante",word:"Palabra o expresión",context:"Contexto de vocabulario",note:"Comentario sobre práctica"};
const rowKey=(row:Candidate)=>JSON.stringify([row.sourceId,row.field]);
function ReviewForm({row,disabled,onSave}:{row:Candidate;disabled:boolean;onSave:(fields:Record<string,unknown>)=>Promise<boolean>}){
 const prior=row.review?.available?row.review:null;
 const [disposition,setDisposition]=useState<Disposition|"">(prior?.payload.disposition??"");
 const [range,setRange]=useState<[number,number]|null>(prior?.payload.start!==null&&prior?.payload.start!==undefined&&prior.payload.end!==null?[prior.payload.start,prior.payload.end]:null);
 const [reason,setReason]=useState(prior?.request.reason??""),[date,setDate]=useState(prior?.payload.occurredDate??""),[confirmed,setConfirmed]=useState(false);
 const original=useRef<HTMLTextAreaElement|null>(null);
 const production=disposition==="production",valid=!!disposition&&reason.trim().length>=3&&confirmed&&(!production||!!range&&range[1]>range[0]&&!!row.text.slice(...range).trim());
 const selectFragment=()=>{const t=original.current;if(!t)return;setRange(t.selectionEnd>t.selectionStart?[t.selectionStart,t.selectionEnd]:null);setConfirmed(false);};
 return <form className="pilot-exchange-form" id="interaction-review-form" onSubmit={e=>{e.preventDefault();if(!valid||disabled||row.status==="source-conflict")return;void onSave({sourceId:row.sourceId,field:row.field,sourceSha256:row.sourceSha256,baseId:row.review?.id??null,disposition,start:production?range![0]:null,end:production?range![1]:null,occurredDate:date||null,reason,reviewed:true});}}>
  <p className="pilot-muted">Ingresado: {new Date(row.ingestedAt).toLocaleString("es-MX")} · {row.sampleId?"Vinculado a una muestra oral; no equivale a otra producción oral.":"Interacción escrita."}</p>
  <label className="field" htmlFor="interaction-original">Texto original (no editable)</label><textarea id="interaction-original" ref={original} value={row.text} readOnly rows={4}/>
  <label className="field">Clasificación<select id="interaction-disposition" value={disposition} disabled={disabled} onChange={e=>{setDisposition(e.target.value as Disposition|"");setRange(null);setConfirmed(false);}} required><option value="">Selecciona…</option>{Object.entries(labels).filter(([k])=>["production","administrative","reference","insufficient"].includes(k)).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
  {production?<div><p>Selecciona el fragmento realmente producido por el estudiante en el texto original.</p><div className="pilot-actions"><button type="button" className="button-secondary" disabled={disabled} onClick={selectFragment}>Usar fragmento seleccionado</button><button type="button" className="button-secondary" disabled={disabled} onClick={()=>{setRange([0,row.text.length]);setConfirmed(false);}}>Usar texto completo</button></div>{range?<p className="pilot-sample" id="interaction-excerpt">{row.text.slice(...range)}</p>:<p className="pilot-muted">Ningún fragmento confirmado.</p>}</div>:null}
  <label className="field">Fecha de ocurrencia (si consta)<input id="interaction-date" type="date" value={date} disabled={disabled} onChange={e=>{setDate(e.target.value);setConfirmed(false);}}/></label>
  <label className="field">Fundamento de atribución o exclusión<textarea id="interaction-reason" required minLength={3} maxLength={800} value={reason} disabled={disabled} onChange={e=>{setReason(e.target.value);setConfirmed(false);}}/></label>
  <label className="pilot-check"><input id="interaction-confirm" type="checkbox" checked={confirmed} disabled={disabled} onChange={e=>setConfirmed(e.target.checked)}/> Confirmo la revisión del original exacto. No equivale a un logro, dificultad ni medición oral.</label>
  <button className="button-primary" disabled={disabled||!valid||row.status==="source-conflict"}>Guardar revisión de interacción</button>
 </form>;
}
export function PilotInteractionCorpus({corpus,disabled,onSave}:{corpus:InteractionCorpus;disabled:boolean;onSave:(fields:Record<string,unknown>)=>Promise<boolean>}){
 const [selected,setSelected]=useState("");
 const row=corpus.rows.find(c=>rowKey(c)===selected);
 const pending=corpus.rows.filter(c=>c.status==="pending").length;
 return <details id="interaction-corpus"><summary>Corpus de interacciones · {pending} por revisar</summary>
 <p>{corpus.rows.length} campos de interacción del estudiante · {corpus.accepted.length} fragmentos atribuidos · {corpus.excluded.length} registros o campos no candidatos.</p>
 <p className="pilot-muted">Las referencias docentes, recibos y campos vacíos no son producción del alumno. La escritura revisada queda disponible como evidencia textual, sin convertirse en una observación de voz ni en una puntuación.</p>
 {corpus.missing.map(m=><p key={m.reviewId} role="alert">{m.reason}</p>)}
 {corpus.rows.length?<><label className="field">Interacción a revisar<select id="interaction-source" value={selected} disabled={disabled} onChange={e=>setSelected(e.target.value)}><option value="">Selecciona…</option>{corpus.rows.map(c=><option key={rowKey(c)} value={rowKey(c)}>{fieldLabel[c.field]??c.field} · {new Date(c.ingestedAt).toLocaleString("es-MX")} · {labels[c.status]}</option>)}</select></label>
 {row?<ReviewForm key={rowKey(row)+":"+row.sourceSha256+":"+row.review?.id} row={row} disabled={disabled} onSave={onSave}/>:null}</>:<p>No hay interacciones textuales registradas.</p>}
 {corpus.accepted.length?<details><summary>Producciones escritas revisadas ({corpus.accepted.length})</summary>{corpus.accepted.map(a=><article className="pilot-sample" key={a.reviewId}><strong>{fieldLabel[a.field]??a.field}</strong><p>{a.text}</p><p className="pilot-muted">Original y revisión enlazados · sin medición oral.</p></article>)}</details>:null}
 {corpus.history.length?<details><summary>Historial de revisiones ({corpus.history.length})</summary>{corpus.history.map(h=><p key={h.id}>{new Date(h.createdAt).toLocaleString("es-MX")} · {fieldLabel[String(h.request.field)]} · {labels[String(h.payload.disposition)]} · {h.available?"Original confirmado":"Original no confirmado"}</p>)}</details>:null}
 </details>;
}
