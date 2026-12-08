"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import type {FrozenCatalog} from "./PilotReportPanel";
type Row={category:string|null;label:string|null;criterion:string;areaId:string;cohort:string;runId:string;state:string;denominator:number;difficulties:number;comparison:{taskClass:string;context:string;modality:string;language:string;help:string};evidenceIds:string[]};
type Cut={studentId:string;name:string;status:string;pendingSources:number|null;runCreatedAt:string|null;rows:Row[];published:FrozenCatalog};
type View={actor:"owner";filter:string|null;roster:{id:string;name:string}[];format:"abdf-catalog-v1";status:string;observedAt:string;durationMs:number;classification:"reviewed-evidence-only";students:Cut[]};
const scopeKey=(x:{category:string|null;criterion:string;comparison:Row["comparison"]})=>JSON.stringify([x.category,x.criterion,x.comparison.taskClass,x.comparison.context,x.comparison.modality,x.comparison.language,x.comparison.help]);
const statusText:Record<string,string>={"reviewed-cut":"Corte revisado recuperado","pending-sources":"Originales pendientes de revisión","pending-review":"Pendiente de evidencia o corrida vigente","lag":"Consulta superior a un minuto","unavailable":"Consulta incompleta o no disponible","empty":"Sin estudiantes asignados"};
export function PilotCatalogPanel(){
 const [open,setOpen]=useState(false),[filter,setFilter]=useState(""),[roster,setRoster]=useState<View["roster"]>([]),[view,setView]=useState<View|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[now,setNow]=useState(0);
 const generation=useRef(0),flight=useRef<AbortController|null>(null);
 const refresh=useCallback(async()=>{
  if(flight.current||document.visibilityState!=="visible")return;
  const n=++generation.current,controller=new AbortController();flight.current=controller;
  setBusy(true);setError("");
  const timeout=window.setTimeout(()=>controller.abort(),50000);
  try{
   const r=await fetch("/api/d02/catalog"+(filter?"?studentId="+encodeURIComponent(filter):""),{cache:"no-store",credentials:"same-origin",signal:controller.signal});
   if(!r.ok){if([401,403,404,409].includes(r.status)&&n===generation.current){setView(null);setRoster([]);}throw Error("Consulta del catálogo no confirmada.");}
   const data=await r.json() as View;
   if(data.actor!=="owner"||data.filter!==(filter||null)||data.format!=="abdf-catalog-v1"||!Array.isArray(data.roster)||!Array.isArray(data.students)||!Number.isFinite(Date.parse(data.observedAt))||!Number.isFinite(data.durationMs)||data.durationMs<0)throw Error("Corte de catálogo incoherente.");
   const permitted=filter?[filter]:data.roster.map(s=>s.id);
   if(new Set(data.students.map(s=>s.studentId)).size!==data.students.length||data.students.length!==permitted.length||data.students.some(s=>!permitted.includes(s.studentId)))throw Error("Ámbito del catálogo no confirmado.");
   if(n===generation.current){setView(data);setRoster(data.roster);setNow(Date.now());}
  }catch{if(n===generation.current)setError("No se pudo confirmar un corte actualizado. No se presume frescura ni clasificación.");}
  finally{window.clearTimeout(timeout);if(n===generation.current){flight.current=null;setBusy(false);setNow(Date.now());}}
 },[filter]);
 useEffect(()=>{
  if(!open)return;
  let live=true;
  const tick=()=>{if(live&&document.visibilityState==="visible"){setNow(Date.now());void refresh();}};
  void Promise.resolve().then(tick);
  const polling=window.setInterval(tick,45000),clock=window.setInterval(()=>{if(live&&document.visibilityState==="visible")setNow(Date.now());},10000);
  document.addEventListener("visibilitychange",tick);
  return()=>{live=false;generation.current++;flight.current?.abort();flight.current=null;window.clearInterval(polling);window.clearInterval(clock);document.removeEventListener("visibilitychange",tick);};
 },[open,refresh]);
 const age=view?Math.max(0,now-Date.parse(view.observedAt)):null;
 return <details open={open} onToggle={e=>{const next=e.currentTarget.open;if(!next){generation.current++;flight.current?.abort();flight.current=null;setView(null);setBusy(false);setError("");}setOpen(next);}}>
  <summary>Catálogo de áreas de oportunidad</summary>
  <p className="pilot-muted">Consulta docente general o filtrada. Las áreas proceden de evidencia individual revisada; la vista general no es un diagnóstico universal. La clasificación automática por IA no está acreditada.</p>
  <div className="field"><label>Estudiante<select value={filter} onChange={e=>{generation.current++;flight.current?.abort();flight.current=null;setView(null);setError("");setFilter(e.target.value);}}><option value="">Todos los asignados</option>{roster.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label></div>
  <button className="button-secondary" onClick={()=>void refresh()} disabled={busy}>Actualizar catálogo</button>
  {busy?<p role="status">Comprobando evidencia…</p>:null}{error?<p role="alert" className="notice error">{error}</p>:null}
  {view?<><p role="status" className="pilot-muted">{statusText[view.status]??"Estado no confirmado"} · Consulta {Math.round(view.durationMs/1000)} s. {age!==null&&age>60000?"Corte de consulta desactualizado. ":""}El tiempo de consulta no acredita el procesamiento automático de datos nuevos.</p>
  {view.students.map(s=>{
   const published=s.published.status==="published"?s.published.items:[],known=new Set(published.map(scopeKey)),current=new Set(s.rows.map(scopeKey));
   return <article key={s.studentId} className="pilot-sample"><h3>{s.name}</h3><p>{statusText[s.status]??"Estado no confirmado"}{s.pendingSources===null?"":" · "+s.pendingSources+" originales pendientes"}</p>
   {s.runCreatedAt?<p className="pilot-muted">Corrida revisada: {new Date(s.runCreatedAt).toLocaleString("es-MX")}</p>:null}
   {s.rows.length?<ul>{s.rows.map(r=><li key={r.cohort}><strong>{r.label??"Sin categoría asignada"}</strong> · {r.criterion} · {r.comparison.taskClass} / {r.comparison.context} · {r.difficulties}/{r.denominator} dificultades. <span className="pilot-muted">{r.evidenceIds.length} observaciones trazables · {known.has(scopeKey(r))?"Coincide con el corte autorizado":"No figura en el corte autorizado"}</span></li>)}</ul>:<p className="pilot-muted">No hay áreas sustentadas recuperadas en este corte; no significa ausencia de dificultades.</p>}
   {s.published.status==="published"?<details><summary>Categorización congelada · v{s.published.rubricVersion}</summary><p className="pilot-muted">Autorizada por el docente el {new Date(s.published.createdAt).toLocaleString("es-MX")}; ninguna diferencia publica automáticamente.</p><ul>{published.map(r=><li key={r.ordinal}>{r.label??"Sin categoría publicada"} · {r.criterion}{s.status==="reviewed-cut"&&!current.has(scopeKey(r))?" · No figura en el corte revisado actual":""}</li>)}</ul></details>:s.published.status==="review-required"?<p>La categorización publicada requiere revisión de su evidencia.</p>:<p className="pilot-muted">No hay categorización publicada confirmada.</p>}
   </article>;
  })}</>:null}
 </details>;
}
