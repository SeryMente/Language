"use client";
import {useState} from "react";
type Plan={objective:string;rationale:string;steps:string[];materials:string;evidence:string;comparison:string};
export type ReportHistoryEntry={id:string;kind:"report-draft"|"publication"|"withdraw-publication";createdAt:string;author:"owner";version:number;status:string;request:Record<string,unknown>;payload:{status:string;teacherNote?:string;nextStep?:string;exercise?:string;successMeasure?:string;plan?:Plan;items?:{criterion:string;comparison:{taskClass:string;context:string};successes:number;difficulties:number;denominator:number}[];relationships?:{interpretation:string;limitations:string}[]}};
const labels:Record<string,string>={"draft-not-published":"Borrador privado","published":"Publicado","superseded":"Sustituido","used":"Publicado desde este borrador","historical":"Publicación histórica","withdrawn":"Retirado","withdrawal":"Retirada"};
function ExactDraft({draft,disabled,onPublish}:{draft:ReportHistoryEntry;disabled:boolean;onPublish:(entry:ReportHistoryEntry)=>void}){
 const [reviewed,setReviewed]=useState(false),p=draft.payload;
 return <article className="pilot-sample" id="report-exact-draft">
 <strong>Borrador privado · propuesta de versión {draft.version}</strong><p className="pilot-muted">Guardado por docente el {new Date(draft.createdAt).toLocaleString("es-MX")}. No visible al estudiante.</p>
 {p.items?.map((x,i)=><p key={i}>{x.criterion} · {x.comparison.taskClass} / {x.comparison.context} · {x.successes}/{x.denominator} logros · {x.difficulties} dificultades</p>)}
 <h4>Anotación docente</h4><p style={{whiteSpace:"pre-wrap"}}>{p.teacherNote}</p><h4>Próxima acción</h4><p>{p.nextStep}</p>{p.exercise?<><h4>Ejercicio</h4><p>{p.exercise}</p><p>{p.successMeasure}</p></>:null}
 {p.plan?<><h4>Plan del borrador</h4><p>{p.plan.objective}</p><p>{p.plan.rationale}</p><ol>{p.plan.steps.map((s,k)=><li key={k}>{s}</li>)}</ol><p>{p.plan.materials}</p><p>{p.plan.evidence}</p><p>{p.plan.comparison}</p></>:null}
 {p.relationships?.map((x,k)=><p key={k}>{x.interpretation} · Límites: {x.limitations}</p>)}
 <label className="pilot-check"><input id="report-draft-confirm" type="checkbox" checked={reviewed} disabled={disabled} onChange={e=>setReviewed(e.target.checked)}/> Revisé este borrador exacto y autorizo compartirlo.</label>
 <button type="button" className="button-primary" disabled={disabled||!reviewed} onClick={()=>{if(reviewed&&!disabled)onPublish(draft);}}>Publicar borrador exacto</button>
 </article>;
}
export function PilotReportHistory({history,currentDraft,disabled,onPublish}:{history:ReportHistoryEntry[];currentDraft:ReportHistoryEntry|null;disabled:boolean;onPublish:(entry:ReportHistoryEntry)=>void}){
 return <div id="report-review-history">
 {currentDraft?<ExactDraft key={currentDraft.id} draft={currentDraft} disabled={disabled} onPublish={onPublish}/>:null}
 {history.length?<details><summary>Historial de informes y revisión ({history.length})</summary>{[...history].reverse().map(e=><article className="pilot-sample" data-report-event={e.id} key={e.id}>
 <strong>{e.kind==="report-draft"?"Propuesta de versión":"Versión"} {e.version} · {labels[e.status]??e.status}</strong><p className="pilot-muted">Docente · {new Date(e.createdAt).toLocaleString("es-MX")}</p>
 {e.payload.teacherNote?<p style={{whiteSpace:"pre-wrap"}}>{e.payload.teacherNote}</p>:null}
 <details><summary>Procedencia de revisión</summary><p>Corte: <code className="pilot-hash">{e.id}</code></p>{typeof e.request.runId==="string"?<p>Corrida: <code className="pilot-hash">{e.request.runId}</code></p>:null}{typeof e.request.draftId==="string"?<p>Borrador: <code className="pilot-hash">{e.request.draftId}</code></p>:null}</details>
 </article>)}</details>:<p className="pilot-muted">Aún no hay versiones de informe guardadas.</p>}
 </div>;
}