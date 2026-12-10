"use client";
import {useEffect,useRef,useState} from "react";
import type {Sample,GoalState,Exchange,HistorySession,PublishedPlanDecision} from "@/lib/pilot-drive";
import {PilotGoalsPanel} from "./PilotGoalsPanel";
import {PilotExchangePanel} from "./PilotExchangePanel";
import {PilotHistoryPanel} from "./PilotHistoryPanel";
import {PilotReportPanel,type Report,type FrozenCatalog} from "./PilotReportPanel";
import {Capture,SampleList} from "./PilotWorkspace";
import {PilotJourney} from "./PilotJourney";
import {studentJourneyState} from "@/lib/pilot-practice-task";
type Assignment={id:string;name:string};
type Snapshot={actor:"owner";mode:"read-only-preview";studentId:string;auditId:string;samples:Sample[];goals:GoalState;items:Exchange[];sessions:HistorySession[];report:Report;catalog?:FrozenCatalog;planDecision:PublishedPlanDecision|null};
async function request<T>(init?:RequestInit):Promise<T>{const r=await fetch("/api/preview",{...init,credentials:"same-origin",cache:"no-store"});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(typeof d.error==="string"?d.error:"Consulta no confirmada.");return d;}
export function PilotStudentPreview({onExit}:{onExit:()=>void}){
 const [roster,setRoster]=useState<Assignment[]>([]),[selected,setSelected]=useState(""),[snapshot,setSnapshot]=useState<Snapshot|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(true);
 const generation=useRef(0),pending=useRef<{studentId:string;requestId:string}|null>(null);
 useEffect(()=>{let live=true;request<{actor:string;students:Assignment[]}>().then(x=>{if(live&&x.actor==="owner"){setRoster(x.students);setSelected(x.students[0]?.id??"");}}).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setBusy(false);});return()=>{live=false;generation.current++;};},[]);
 const load=async()=>{if(!selected||busy)return;const n=++generation.current;setSnapshot(null);setBusy(true);setError("");const q=pending.current?.studentId===selected?pending.current:{studentId:selected,requestId:crypto.randomUUID()};pending.current=q;
 try{const s=await request<Snapshot>({method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(q)});if(s.actor!=="owner"||s.mode!=="read-only-preview"||s.studentId!==selected||!s.auditId)throw Error("Respuesta de consulta incoherente.");if(n===generation.current){setSnapshot(s);pending.current=null;}}catch(e){if(n===generation.current)setError(e instanceof Error?e.message:"Consulta no confirmada.");}finally{if(n===generation.current)setBusy(false);}};
 const revalidatePrint=async()=>{
  if(!snapshot||busy||snapshot.studentId!==selected)return null;const n=generation.current;
  try{const fresh=await request<Snapshot>({method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({studentId:selected,requestId:crypto.randomUUID()})});
   if(n!==generation.current||fresh.actor!=="owner"||fresh.mode!=="read-only-preview"||fresh.studentId!==selected||!fresh.auditId)return null;
   if(JSON.stringify(fresh.report)!==JSON.stringify(snapshot.report)||JSON.stringify(fresh.catalog??null)!==JSON.stringify(snapshot.catalog??null)){setSnapshot(fresh);setError("El informe cambió; revisa el nuevo corte antes de imprimir.");return null;}
   return {report:fresh.report,catalog:fresh.catalog,planDecision:fresh.planDecision,writeMode:"anchor-required" as const};
  }catch{if(n===generation.current){setSnapshot(null);setError("No se confirmó el permiso o el corte del informe.");}return null;}
 };
 const audio=(kind:"history"|"practice",id:string)=>"/api/preview/audio/"+encodeURIComponent(id)+"?kind="+kind+"&studentId="+encodeURIComponent(snapshot?.studentId??"");
 return <div aria-label="Vista docente como estudiante"><section className="pilot-panel"><div className="pilot-panel-head"><div><div className="eyebrow">Docente · consulta de estudiante</div><h1>Ver como estudiante</h1></div><button className="button-secondary" onClick={onExit}>Volver al expediente</button></div><p>Conservas tu identidad docente. No puedes grabar, compartir, consentir, proponer objetivos ni enviar mensajes como el estudiante. No se incluyen borradores locales o datos fuera de la relación.</p><div className="field"><label>Alumno asignado<select value={selected} disabled={busy} onChange={e=>{generation.current++;setSnapshot(null);setError("");pending.current=null;setSelected(e.target.value);}}><option value="">Selecciona…</option>{roster.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label></div><button className="button-primary" disabled={busy||!selected} onClick={()=>void load()}>{snapshot?"Actualizar vista":"Consultar vista"}</button>{busy?<p role="status">Consultando…</p>:null}{error?<p role="alert" className="notice error">{error}</p>:null}{snapshot?<p role="status">Vista de {roster.find(s=>s.id===snapshot.studentId)?.name} · Solo consulta · Comprobante {snapshot.auditId}</p>:null}</section>
 {snapshot?<div key={snapshot.studentId+":"+snapshot.auditId}>
 <PilotJourney role="student" studentState={studentJourneyState({studentId:snapshot.studentId,samples:snapshot.samples,reportView:{report:snapshot.report,planDecision:snapshot.planDecision}})}/>
 <PilotGoalsPanel role="student" previewState={snapshot.goals}/>
 <div id="practice-evidence"><Capture onSaved={async()=>{}} readOnly reportView={{report:snapshot.report,catalog:snapshot.catalog,planDecision:snapshot.planDecision,writeMode:"anchor-required"}}/>
 <SampleList samples={snapshot.samples} loading={false} error="" onRefresh={()=>void load()} audioURL={id=>audio("practice",id)}/></div>
 <PilotExchangePanel role="student" samples={snapshot.samples} previewItems={snapshot.items} historyAudioURL={id=>audio("history",id)}/>
 <PilotHistoryPanel role="student" previewSessions={snapshot.sessions} historyAudioURL={id=>audio("history",id)}/>
 <PilotReportPanel readOnly revalidatePrint={revalidatePrint} view={{report:snapshot.report,catalog:snapshot.catalog,planDecision:snapshot.planDecision,writeMode:"anchor-required"}}/>
 </div>:null}
 </div>;
}
