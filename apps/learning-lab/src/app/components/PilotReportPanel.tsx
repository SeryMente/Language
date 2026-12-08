"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {TAXONOMY} from "@/lib/d02-taxonomy.mjs";
import {compareLongitudinalSeries} from "@/lib/d02-longitudinal.mjs";
import {PilotPlanDecision} from "./PilotPlanDecision";
import {createReportPrintFrame} from "@/lib/report-print";
import type {PublishedPlanDecision} from "@/lib/pilot-drive";
type Point={order:number;phase:"base"|"new"|"followup";successes:number;difficulties:number;denominator:number};
type Relation={narrativeItem:number;supportItem:number;supportTaxonomy:keyof typeof TAXONOMY;productionCount:number;interpretation:string;limitations:string;scope:"reviewed-coobservation-not-causality"};
type Item={series?:Point[];taxonomy?:keyof typeof TAXONOMY;criterion:string;comparison:{taskClass:string;context:string;modality:string;language:string;help:string};successes:number;difficulties:number;denominator:number;insufficient:number;excluded:number;state:string;recurrence:number;transfers:number};
export type Report={status:"empty"}|{status:"unavailable"}|{status:"review-required"}|{status:"published";createdAt:string;review?:{version:number;author:"owner";reviewedAt:string};goalVersion:number;rubricVersion:number;items:Item[];relationships?:Relation[];teacherNote:string;nextStep:string;exercise?:string;successMeasure?:string;planId?:string;plan?:{objective:string;rationale:string;steps:string[];materials:string;evidence:string;comparison:string}};
const states:Record<string,string>={"observation":"Observación inicial","corroborated":"Dificultad recurrente","reopened":"Requiere nueva práctica","provisional-resolution":"Resolución provisional","retention-observed":"Retención observada","observed-success":"Fortaleza observada","insufficient-evidence":"Evidencia insuficiente"};
const phaseLabels={base:"Línea base",new:"Nueva producción",followup:"Seguimiento"};
function Progress({series}:{series:Point[]}){
 return <div><h4>Producciones comparables</h4><p className="pilot-muted">Cada fila muestra ocasiones revisadas de un mismo criterio, no una nota general. El orden corresponde al registro de evidencia.</p>
 {series.map(p=><div key={p.phase+":"+p.order} className="pilot-sample"><span>{phaseLabels[p.phase]} · orden {p.order}</span><meter min={0} max={p.denominator} value={p.successes} aria-label={p.successes+" logros de "+p.denominator+" oportunidades"}/><span>{p.successes}/{p.denominator} logros · {p.difficulties} dificultades</span></div>)}
 {!series.some(p=>p.phase!=="base")?<p className="pilot-muted">Todavía no hay una producción posterior elegible para comparar.</p>:null}
 </div>;
}

const percent=(n:number)=>new Intl.NumberFormat("es-MX",{maximumSignificantDigits:4}).format(n);
const signed=(n:number)=> (n>0?"+":"")+percent(n);
function Comparison({item}:{item:Item}){
 const result=compareLongitudinalSeries(item.series??[],item);
 if(!result)return <p role="status" className="notice">No se pudo reconciliar la comparación con la línea base publicada. No se presenta una variación.</p>;
 return <section aria-label="Comparación longitudinal revisada" data-report-comparison>
  <h4>Comparación con la línea base</h4>
  <p className="pilot-muted">Proporción de logros en oportunidades comparables del mismo criterio. Cada fase conserva su denominador. Son cambios observados, no una atribución causal ni una garantía de retención.</p>
  {result.items.map((phase:{phase:Point["phase"];successes:number;difficulties:number;denominator:number;rate:number|null;deltaPoints:number|null;relativePercent:number|null;direction:string})=><div className="pilot-sample" key={phase.phase} data-comparison-phase={phase.phase}>
   <strong>{phaseLabels[phase.phase]}</strong>
   {phase.rate===null?<p className="pilot-muted">Sin oportunidades comparables acreditadas en esta fase. No se estima un porcentaje.</p>:<>
    <p>{phase.successes}/{phase.denominator} logros ({percent(100*phase.rate)} %) · {phase.difficulties} dificultades</p>
    {phase.deltaPoints!==null?<p>{phase.direction==="increase"?"Aumento observado":phase.direction==="decrease"?"Disminución observada":"Sin variación observada"}: {signed(phase.deltaPoints)} puntos porcentuales respecto a la línea base.{phase.relativePercent===null?" Variación relativa no definida con línea base de cero.":" Variación relativa: "+signed(phase.relativePercent)+" %."}</p>:null}
   </>}
  </div>)}
 </section>;
}

export type FrozenCatalog={status:"empty"|"unavailable"}|{status:"review-required";version:string;createdAt:string;goalVersion:number;rubricVersion:number}|{status:"published";version:string;createdAt:string;goalVersion:number;rubricVersion:number;items:{ordinal:number;criterion:string;category:string|null;label:string|null;comparison:{taskClass:string;context:string;modality:string;language:string;help:string}}[]};
export type StudentReportView={report:Report;catalog?:FrozenCatalog;planDecision:PublishedPlanDecision|null;writeMode:"atomic-v2"|"anchor-required"};
type ReadState={key:string;view:StudentReportView|null;checking:boolean;failed:boolean};
// One authenticated read for the report, decision and agreed practice.
// A transient failure retains the draft-bearing view but blocks its actions.
export function useStudentReport(key:string|null){
 const [state,setState]=useState<ReadState|null>(null),seq=useRef(0),flight=useRef<AbortController|null>(null);
 const refresh=useCallback(async(force=false):Promise<StudentReportView|null>=>{
  if(!key||flight.current&&!force)return null;
  const n=++seq.current;flight.current?.abort();const controller=new AbortController();flight.current=controller;
  setState(old=>({key,view:old?.key===key?old.view:null,checking:true,failed:false}));
  let denied=false;
  try{
   const r=await fetch("/api/practice/report",{headers:{"x-abdf-expected-actor":"student:"+key},credentials:"same-origin",cache:"no-store",signal:controller.signal});
   denied=r.status===401||r.status===403||r.status===409;if(!r.ok)throw Error("No se confirmó el informe.");
   const x=await r.json() as StudentReportView;
   if(!x.report||!["empty","review-required","published"].includes(x.report.status)||!["atomic-v2","anchor-required"].includes(x.writeMode)||x.planDecision===undefined||(x.planDecision&&(x.report.status!=="published"||x.planDecision.planId!==x.report.planId)))throw Error("Corte de informe incoherente.");
   if(seq.current!==n)return null;
   setState({key,view:x,checking:false,failed:false});return x;
  }catch{
   if(seq.current===n&&!controller.signal.aborted)setState(old=>({key,view:!denied&&old?.key===key?old.view:null,checking:false,failed:true}));
   return null;
  }finally{if(seq.current===n)flight.current=null;}
 },[key]);
 useEffect(()=>{
  if(!key)return;
  let live=true;
  const visible=()=>{if(live&&document.visibilityState==="visible")void refresh();};
  void Promise.resolve().then(()=>{if(live)void refresh();});
  const goalChanged=()=>{if(live)void refresh(true);};
  window.addEventListener("focus",visible);document.addEventListener("visibilitychange",visible);window.addEventListener("abdf-goal-published",goalChanged);
  return()=>{live=false;seq.current++;flight.current?.abort();flight.current=null;window.removeEventListener("focus",visible);document.removeEventListener("visibilitychange",visible);window.removeEventListener("abdf-goal-published",goalChanged);};
 },[key,refresh]);
 const current=key&&state?.key===key?state:null;
 return{view:current?.view??null,checking:current?.checking??Boolean(key),failed:current?.failed??false,refresh};
}
export function PilotReportPanel({view,expectedActor,checking=false,failed=false,readOnly=false,onRefresh,revalidatePrint}:{view:StudentReportView|null;expectedActor?:string;checking?:boolean;failed?:boolean;readOnly?:boolean;onRefresh?:(force?:boolean)=>Promise<StudentReportView|null>;revalidatePrint?:()=>Promise<StudentReportView|null>}){
 const data=view?.report??null,catalog=view?.catalog;
 const content=useRef<HTMLDivElement|null>(null),frame=useRef<HTMLIFrameElement|null>(null),printing=useRef(false),epoch=useRef(0);
 const [printBusy,setPrintBusy]=useState(false),[printError,setPrintError]=useState("");
 useEffect(()=>()=>{epoch.current++;frame.current?.remove();frame.current=null;},[]);
 const print=async()=>{
  if(printing.current||checking||failed||data?.status!=="published"||(!revalidatePrint&&!onRefresh))return;
  const initial=content.current,n=epoch.current;printing.current=true;setPrintBusy(true);setPrintError("");
  try{
   const fresh=await (revalidatePrint?revalidatePrint():onRefresh!(true));
   if(!fresh||fresh.report.status!=="published"||JSON.stringify(fresh.report)!==JSON.stringify(data)||JSON.stringify(fresh.catalog??null)!==JSON.stringify(catalog??null)||epoch.current!==n||!initial||content.current!==initial||!initial.isConnected||initial.closest("[inert]"))throw Error("El corte cambió o no pudo confirmarse. Actualiza y vuelve a imprimir.");
   frame.current?.remove();const prepared=createReportPrintFrame(initial);frame.current=prepared;
   prepared.contentWindow!.addEventListener("afterprint",()=>{prepared.remove();if(frame.current===prepared)frame.current=null;},{once:true});
   prepared.contentWindow!.print();
  }catch(e){if(epoch.current===n)setPrintError(e instanceof Error?e.message:"No se pudo preparar el informe.");}
  finally{printing.current=false;if(epoch.current===n)setPrintBusy(false);}
 };
 const sameCatalog=catalog?.status==="published"&&data?.status==="published"&&catalog.createdAt===data.createdAt&&catalog.goalVersion===data.goalVersion&&catalog.rubricVersion===data.rubricVersion;
 return <section className="pilot-panel" aria-labelledby="report-heading" aria-busy={!readOnly&&checking}>
  <div className="pilot-panel-head"><div><div className="eyebrow">Tu aprendizaje · Evidencia revisada</div><h2 id="report-heading">Informe de aprendizaje</h2></div>{!readOnly?<button className="button-secondary" disabled={checking} onClick={()=>void onRefresh?.(true)}>Actualizar informe</button>:null}{data?.status==="published"&&(revalidatePrint||onRefresh)?<button className="button-secondary" disabled={checking||failed||printBusy} onClick={()=>void print()}>{printBusy?"Verificando para imprimir…":"Imprimir informe"}</button>:null}</div>
  {printError?<p role="alert" className="notice error">{printError}</p>:null}
  {!readOnly&&(checking||failed)&&data!==null?<p role="status" className="notice">{checking?"Verificando vigencia del informe. El último corte consultado no se da por confirmado hasta terminar la consulta.":"Último corte del informe sin revalidar. Actualiza antes de decidir o iniciar una práctica acordada."}</p>:null}
  {catalog?.status==="review-required"?<p role="status" className="notice">La categorización autorizada requiere revisión docente; no se ha sustituido por una nueva clasificación.</p>:null}
  {catalog?.status==="published"?<div className="pilot-muted"><p>Categorización autorizada por tu docente · {new Date(catalog.createdAt).toLocaleString("es-MX")} · Criterios v{catalog.rubricVersion}. Solo cambia con una nueva publicación.</p>{!sameCatalog?<ul>{catalog.items.map(item=><li key={item.ordinal}><strong>{item.label??"Sin categoría publicada"}</strong> · {item.criterion} · {item.comparison.taskClass} / {item.comparison.context}</li>)}</ul>:null}</div>:null}
  {data===null?<p role="status">{failed?"No se pudo confirmar el informe. Vuelve a consultar.":"Consultando informe…"}</p>:data.status==="empty"?<p className="pilot-muted">Tu docente aún no ha compartido un informe revisado. Tus prácticas y objetivos siguen disponibles.</p>:data.status==="review-required"?<p role="status" className="notice">El informe necesita una nueva revisión de tu docente. Tus grabaciones y acuerdos anteriores se conservan; consulta el informe cuando se haya revisado nuevamente.</p>:data.status==="unavailable"?<p role="status" className="notice">No se pudo confirmar el informe. Vuelve a consultar.</p>:<>
  <div ref={content} data-abdf-print-content="published"><p className="pilot-muted">{data.review?"Informe v"+data.review.version+" · Revisado por docente · ":""}Publicado el {new Date(data.createdAt).toLocaleString("es-MX")} · Objetivo v{data.goalVersion} · Criterios v{data.rubricVersion}. Este corte describe las oportunidades observadas, no tu nivel general.</p>
  {data.items.map((item,i)=><article className="pilot-sample" key={i}><strong>{item.criterion}</strong>{item.taxonomy?<span className="pilot-muted">{sameCatalog&&catalog?.status==="published"?catalog.items[i]?.label:TAXONOMY[item.taxonomy]?.label}</span>:null}<span className="pilot-status">{states[item.state]??"Observación revisada"}</span><p>{item.comparison.taskClass} · {item.comparison.context}</p><p>{item.successes} logros · {item.difficulties} dificultades · {item.denominator} ocasiones evaluables</p>{item.insufficient||item.excluded?<p className="pilot-muted">Evidencia insuficiente: {item.insufficient} · Observaciones excluidas: {item.excluded}</p>:null}{item.series?<><Comparison item={item}/><Progress series={item.series}/></>:null}</article>)}
  {data.relationships?.length?<section aria-label="Relaciones revisadas de la narración"><h3>Cómo se relacionan tus capacidades</h3><p className="pilot-muted">Son relaciones observadas en la evidencia revisada, no una prueba de causa y efecto.</p>{data.relationships.map((r,i)=><article className="pilot-sample" key={i}><strong>{data.items[r.narrativeItem]?.criterion} ↔ {data.items[r.supportItem]?.criterion}</strong><p className="pilot-muted">{TAXONOMY[r.supportTaxonomy]?.label} · {r.productionCount} {r.productionCount===1?"producción coobservada":"producciones coobservadas"}</p><p style={{whiteSpace:"pre-wrap"}}>{r.interpretation}</p><p><strong>Límites:</strong> {r.limitations}</p></article>)}</section>:null}
  <div><h3>Comentario de tu docente</h3><p style={{whiteSpace:"pre-wrap"}}>{data.teacherNote}</p></div><div><h3>Próxima acción para acordar</h3><p style={{whiteSpace:"pre-wrap"}}>{data.nextStep}</p></div>{data.exercise?<div><h3>Tu próxima práctica</h3><p style={{whiteSpace:"pre-wrap"}}>{data.exercise}</p>{data.plan?<div className="pilot-plan-fields"><h4>Objetivo</h4><p>{data.plan.objective}</p><h4>Por qué esta práctica</h4><p>{data.plan.rationale}</p><h4>Pasos</h4><ol>{data.plan.steps.map((s,i)=><li key={i}>{s}</li>)}</ol><h4>Materiales</h4><p>{data.plan.materials}</p><h4>Evidencia</h4><p>{data.plan.evidence}</p><h4>Cómo compararemos</h4><p>{data.plan.comparison}</p></div>:null}<h4>Cómo reconoceremos el resultado</h4><p style={{whiteSpace:"pre-wrap"}}>{data.successMeasure}</p>{data.planId?<div data-print-exclude><PilotPlanDecision key={data.planId} expectedActor={expectedActor} planId={data.planId} current={view?.planDecision??null} readOnly={readOnly} checking={checking||failed} writable={view?.writeMode==="atomic-v2"} onRefresh={onRefresh}/></div>:null}</div>:null}</div>
  </>}
 </section>;
}
