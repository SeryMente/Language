"use client";
import {useEffect,useState} from "react";
import {TAXONOMY} from "@/lib/d02-taxonomy.mjs";
import {PilotPlanDecision} from "./PilotPlanDecision";
import type {Exchange} from "@/lib/pilot-drive";
type Point={order:number;phase:"base"|"new"|"followup";successes:number;difficulties:number;denominator:number};
type Relation={narrativeItem:number;supportItem:number;supportTaxonomy:keyof typeof TAXONOMY;productionCount:number;interpretation:string;limitations:string;scope:"reviewed-coobservation-not-causality"};
type Item={series?:Point[];taxonomy?:keyof typeof TAXONOMY;criterion:string;comparison:{taskClass:string;context:string;modality:string;language:string;help:string};successes:number;difficulties:number;denominator:number;insufficient:number;excluded:number;state:string;recurrence:number;transfers:number};
export type Report={status:"empty"}|{status:"unavailable"}|{status:"review-required"}|{status:"published";createdAt:string;goalVersion:number;rubricVersion:number;items:Item[];relationships?:Relation[];teacherNote:string;nextStep:string;exercise?:string;successMeasure?:string;planId?:string;plan?:{objective:string;rationale:string;steps:string[];materials:string;evidence:string;comparison:string}};
const states:Record<string,string>={"observation":"Observación inicial","corroborated":"Dificultad recurrente","reopened":"Requiere nueva práctica","provisional-resolution":"Resolución provisional","retention-observed":"Retención observada","observed-success":"Fortaleza observada","insufficient-evidence":"Evidencia insuficiente"};
const phaseLabels={base:"Línea base",new:"Nueva producción",followup:"Seguimiento"};
function Progress({series}:{series:Point[]}){
 return <div><h4>Producciones comparables</h4><p className="pilot-muted">Cada fila muestra ocasiones revisadas de un mismo criterio, no una nota general. El orden corresponde al registro de evidencia.</p>
 {series.map(p=><div key={p.phase+":"+p.order} className="pilot-sample"><span>{phaseLabels[p.phase]} · orden {p.order}</span><meter min={0} max={p.denominator} value={p.successes} aria-label={p.successes+" logros de "+p.denominator+" oportunidades"}/><span>{p.successes}/{p.denominator} logros · {p.difficulties} dificultades</span></div>)}
 {!series.some(p=>p.phase!=="base")?<p className="pilot-muted">Todavía no hay una producción posterior elegible para comparar.</p>:null}
 </div>;
}
export function PilotReportPanel({previewReport,previewItems}:{previewReport?:Report;previewItems?:Exchange[]}){
 const [report,setReport]=useState<Report|null>(previewReport??null),[revision,setRevision]=useState(0),[checking,setChecking]=useState(previewReport===undefined);
 useEffect(()=>{
  if(previewReport!==undefined)return;
  let live=true,request:AbortController|null=null;
  // Revalidate when returning to the workspace. Retain the last cut only as
  // explicitly unconfirmed while checking; do not destroy a same-plan draft.
  const refresh=async()=>{
   if(!live||request)return;
   const controller=new AbortController();request=controller;setChecking(true);
   try{
    const r=await fetch("/api/practice/report",{credentials:"same-origin",cache:"no-store",signal:controller.signal});
    if(!r.ok)throw Error("No se confirmó el informe.");
    const x=await r.json();
    if(live)setReport(x.report as Report);
   }catch{if(live&&!controller.signal.aborted)setReport({status:"unavailable"});}
   finally{request=null;if(live)setChecking(false);}
  };
  const visible=()=>{if(document.visibilityState==="visible")void refresh();};
  void Promise.resolve().then(refresh);
  window.addEventListener("focus",visible);document.addEventListener("visibilitychange",visible);
  return()=>{live=false;request?.abort();window.removeEventListener("focus",visible);document.removeEventListener("visibilitychange",visible);};
 },[previewReport,revision]);
 const data=previewReport??report;
 return <section className="pilot-panel" aria-labelledby="report-heading" aria-busy={previewReport===undefined&&checking}>
  <div className="pilot-panel-head"><div><div className="eyebrow">Tu aprendizaje · Evidencia revisada</div><h2 id="report-heading">Informe de aprendizaje</h2></div>{previewReport===undefined?<button className="button-secondary" disabled={checking} onClick={()=>{setChecking(true);setRevision(n=>n+1);}}>Actualizar informe</button>:null}</div>
  {previewReport===undefined&&checking&&data!==null?<p role="status" className="notice">Verificando vigencia del informe. El último corte consultado no se da por confirmado hasta terminar la consulta.</p>:null}
  {data===null?<p role="status">Consultando informe…</p>:data.status==="empty"?<p className="pilot-muted">Tu docente aún no ha compartido un informe revisado. Tus prácticas y objetivos siguen disponibles.</p>:data.status==="review-required"?<p role="status" className="notice">El informe necesita una nueva revisión de tu docente. Tus grabaciones y acuerdos anteriores se conservan; consulta el informe cuando se haya revisado nuevamente.</p>:data.status==="unavailable"?<p role="status" className="notice">No se pudo confirmar el informe. Vuelve a consultar.</p>:<>
  <p className="pilot-muted">Publicado el {new Date(data.createdAt).toLocaleString("es-MX")} · Objetivo v{data.goalVersion} · Criterios v{data.rubricVersion}. Este corte describe las oportunidades observadas, no tu nivel general.</p>
  {data.items.map((item,i)=><article className="pilot-sample" key={i}><strong>{item.criterion}</strong>{item.taxonomy?<span className="pilot-muted">{TAXONOMY[item.taxonomy]?.label}</span>:null}<span className="pilot-status">{states[item.state]??"Observación revisada"}</span><p>{item.comparison.taskClass} · {item.comparison.context}</p><p>{item.successes} logros · {item.difficulties} dificultades · {item.denominator} ocasiones evaluables</p>{item.insufficient||item.excluded?<p className="pilot-muted">Evidencia insuficiente: {item.insufficient} · Observaciones excluidas: {item.excluded}</p>:null}{item.series?<Progress series={item.series}/>:null}</article>)}
  {data.relationships?.length?<section aria-label="Relaciones revisadas de la narración"><h3>Cómo se relacionan tus capacidades</h3><p className="pilot-muted">Son relaciones observadas en la evidencia revisada, no una prueba de causa y efecto.</p>{data.relationships.map((r,i)=><article className="pilot-sample" key={i}><strong>{data.items[r.narrativeItem]?.criterion} ↔ {data.items[r.supportItem]?.criterion}</strong><p className="pilot-muted">{TAXONOMY[r.supportTaxonomy]?.label} · {r.productionCount} {r.productionCount===1?"producción coobservada":"producciones coobservadas"}</p><p style={{whiteSpace:"pre-wrap"}}>{r.interpretation}</p><p><strong>Límites:</strong> {r.limitations}</p></article>)}</section>:null}
  <div><h3>Comentario de tu docente</h3><p style={{whiteSpace:"pre-wrap"}}>{data.teacherNote}</p></div><div><h3>Próxima acción para acordar</h3><p style={{whiteSpace:"pre-wrap"}}>{data.nextStep}</p></div>{data.exercise?<div><h3>Tu próxima práctica</h3><p style={{whiteSpace:"pre-wrap"}}>{data.exercise}</p>{data.plan?<div className="pilot-plan-fields"><h4>Objetivo</h4><p>{data.plan.objective}</p><h4>Por qué esta práctica</h4><p>{data.plan.rationale}</p><h4>Pasos</h4><ol>{data.plan.steps.map((s,i)=><li key={i}>{s}</li>)}</ol><h4>Materiales</h4><p>{data.plan.materials}</p><h4>Evidencia</h4><p>{data.plan.evidence}</p><h4>Cómo compararemos</h4><p>{data.plan.comparison}</p></div>:null}<h4>Cómo reconoceremos el resultado</h4><p style={{whiteSpace:"pre-wrap"}}>{data.successMeasure}</p>{data.planId?<PilotPlanDecision key={data.planId} planId={data.planId} checking={previewReport===undefined&&checking} previewItems={previewReport!==undefined?previewItems??[]:undefined}/>:null}</div>:null}
  </>}
 </section>;
}
