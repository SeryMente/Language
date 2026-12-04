"use client";
import {useState} from "react";
import {compareD02Experiment} from "@/lib/d02-experiment.mjs";
import {exportD02Experiment,verifyD02Experiment,D02_EXPORT_MAX_BYTES} from "@/lib/d02-experiment-export.mjs";
type Params={corroborate:number;transfer:number;priority:"impact"|"frequency"};
const defaults:Params={corroborate:2,transfer:2,priority:"impact"};
const stateLabel:Record<string,string>={"insufficient-evidence":"Evidencia insuficiente","observed-success":"Logro observado","corroborated":"Dificultad corroborada","observation":"Observación","provisional-resolution":"Resolución provisional","retention-observed":"Retención observada","reopened":"Reapertura"};
const actionLabel:Record<string,string>={"propose-practice":"Proponer práctica","exploratory-practice":"Práctica exploratoria","collect-evidence":"Recabar evidencia","followup":"Seguimiento","maintain":"Mantener","strength":"Conservar logro"};
const rankLabel=(r:{kind:string;position:number}|null)=>r?(r.kind==="intervention"?"Intervención":"Investigación")+" "+r.position:"Sin rango";
export function PilotD02Experiment({payload}:{payload:unknown}){
 const [p,setP]=useState<Params>({...defaults}),[result,setResult]=useState<ReturnType<typeof compareD02Experiment>|null>(null),[error,setError]=useState("");

 const [fileBusy,setFileBusy]=useState(false),[fileMessage,setFileMessage]=useState(""),[fileError,setFileError]=useState("");
 const download=async()=>{if(fileBusy||!result)return;setFileBusy(true);setFileMessage("");setFileError("");try{const raw=await exportD02Experiment(payload,result.parameters);const url=URL.createObjectURL(new Blob([raw],{type:"application/json"}));try{const a=document.createElement("a");a.href=url;a.download="abdf-d02-ensayo-"+result.referenceResultSha256.slice(0,12)+".json";a.click();setFileMessage("Archivo preparado para descarga local. No se publicó ni modificó el expediente.");}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}}catch(e){setFileError(e instanceof Error?e.message:"No se pudo exportar.");}finally{setFileBusy(false);}};
 const verifyFile=async(file:File|undefined)=>{if(!file||fileBusy)return;setFileBusy(true);setFileMessage("");setFileError("");try{if(file.size>D02_EXPORT_MAX_BYTES)throw Error("Archivo superior a 1 MiB.");const v=await verifyD02Experiment(await file.text());setFileMessage("Reproducción local verificada: "+v.groups+" grupos, "+v.changedGroups+" cambios; referencia "+v.referenceResultSha256.slice(0,12)+". No se importó al expediente ni se adoptó ninguna regla.");}catch(e){setFileError(e instanceof Error?e.message:"No se pudo verificar.");}finally{setFileBusy(false);}};
 const change=(v:Partial<Params>)=>{setP(q=>({...q,...v}));setResult(null);setError("");};
 const compare=(v:Params)=>{try{setResult(compareD02Experiment(payload,v));setError("");}catch(e){setResult(null);setError(e instanceof Error?e.message:"Ensayo no acreditado.");}};
 return <div className="pilot-exchange-form" aria-labelledby="d02-experiment-heading">
  <h3 id="d02-experiment-heading">Referencia y variante · ensayo docente local</h3>
  <p>La corrida guardada no cambia. El ensayo reutiliza su evidencia, corte y rúbrica; no registra observaciones, no adopta reglas y no publica resultados al estudiante.</p>
  <p><strong>Referencia:</strong> corroborar con 2 producciones independientes; resolver provisionalmente con 2 producciones nuevas; prioridad por impacto/relevancia.</p>
  <div className="field"><label>Umbral variante de corroboración<select value={p.corroborate} onChange={e=>change({corroborate:Number(e.target.value)})}>{[1,2,3,4,5,6].map(n=><option key={n} value={n}>{n}</option>)}</select></label></div>
  <div className="field"><label>Umbral variante de transferencia<select value={p.transfer} onChange={e=>change({transfer:Number(e.target.value)})}>{[1,2,3,4,5,6].map(n=><option key={n} value={n}>{n}</option>)}</select></label></div>
  <div className="field"><label>Prioridad variante<select value={p.priority} onChange={e=>change({priority:e.target.value==="frequency"?"frequency":"impact"})}><option value="impact">Impacto y relevancia</option><option value="frequency">Frecuencia (experimental)</option></select></label></div>
  <button type="button" className="button-primary" onClick={()=>compare(p)}>Comparar variante con referencia</button>{" "}
  <button type="button" className="button-secondary" onClick={()=>{const v={...defaults};setP(v);compare(v);}}>Restaurar referencia</button>

  <div className="notice"><p><strong>Archivo privado.</strong> Incluye las observaciones revisadas, intervalos, criterios y resultados de esta corrida; no incluye audio ni credenciales. Conserva el archivo únicamente en un entorno docente autorizado. No lo envíes a terceros.</p>
  <button type="button" className="button-secondary" disabled={!result||fileBusy} onClick={()=>void download()}>Descargar ensayo privado reproducible (.json)</button>
  <label>Verificar localmente un archivo de ensayo <input type="file" accept=".json,application/json" disabled={fileBusy} onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value="";void verifyFile(f);}}/></label>
  {fileMessage?<p role="status">{fileMessage}</p>:null}{fileError?<p role="alert" className="notice error">{fileError}</p>:null}</div>
  {error?<p role="alert" className="notice error">{error}</p>:null}
  {result?<div role="status"><p><strong>Evidencia y denominadores sin cambios.</strong> {result.rows.filter(r=>r.changed).length} grupos con cambio de decisión de {result.rows.length} grupos comparados. Una evidencia insuficiente sigue siendo insuficiente.</p>
   <p>Parámetros modificados: {result.changedParameters.length?result.changedParameters.map(x=>x.label+": "+x.reference+" → "+x.variant).join("; "):"ninguno; se restauró la referencia."}</p>
   <p>Entrada de referencia: <code className="pilot-hash">{result.inputSha256}</code></p><p>Resultado guardado: <code className="pilot-hash">{result.referenceResultSha256}</code></p>
   <div style={{overflowX:"auto"}}><table><thead><tr><th>Área / ejercicio propuesto</th><th>Evidencia fija</th><th>Referencia</th><th>Variante no adoptada</th><th>Explicación</th></tr></thead><tbody>{result.rows.map(r=><tr key={r.cohort}><td>{r.criterion}<small style={{display:"block"}}>{r.exercise}</small></td><td>{r.measurement.difficulties}/{r.measurement.denominator} dificultades · {r.recurrence} producciones con dificultad{r.measurement.denominator===0?<small style={{display:"block"}}>Sin estimación</small>:null}</td><td>{stateLabel[r.reference.state]??r.reference.state}<small style={{display:"block"}}>{actionLabel[r.reference.action.type]??r.reference.action.type} · {rankLabel(r.reference.rank)} · {r.reference.transfers} nuevas</small></td><td>{stateLabel[r.variant.state]??r.variant.state}<small style={{display:"block"}}>{actionLabel[r.variant.action.type]??r.variant.action.type} · {rankLabel(r.variant.rank)} · {r.variant.transfers} nuevas</small></td><td>{r.changed?"Cambió la decisión con los parámetros indicados; no cambió ninguna observación.":"Sin cambio de decisión."}<details><summary>Comparar acciones y trazas</summary><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{JSON.stringify({reference:r.reference,variant:r.variant,referenceTransitions:r.referenceTransitions,variantTransitions:r.variantTransitions},null,2)}</pre></details></td></tr>)}</tbody></table></div>
  </div>:null}
 </div>;
}
