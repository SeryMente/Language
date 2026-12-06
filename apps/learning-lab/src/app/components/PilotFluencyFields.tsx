"use client";
import {useState} from "react";
import {FLUENCY_METHOD,WORD_CONVENTION} from "@/lib/pilot-fluency.mjs";
export type FluencyEvidence={method:string;wordConvention:string;words:number;minimumPauseMs:number;pauses:{startMs:number;endMs:number}[];reviewed:true;singleSpeakerTurn:true;windowMs:number;pauseCount:number;pauseTimeMs:number;wordsPerMinute:number;pauseShare:number;scope:string};
export function fluencyFormFields(form:FormData){
 if(form.get("fluency-enabled")!=="on")return {};
 const raw=String(form.get("fluency-pauses")??"").trim();
 const pauses=raw?raw.split(/\r?\n/).filter(l=>l.trim()).map(l=>{
  const match=/^\s*(\d+)\s*[;,]\s*(\d+)\s*$/.exec(l);
  if(!match)throw Error("Usa una pausa por línea: inicio y fin en milisegundos, separados por coma.");
  return{startMs:Number(match[1]),endMs:Number(match[2])};
 }):[];
 return{fluencyEvidence:{method:FLUENCY_METHOD,wordConvention:WORD_CONVENTION,words:Number(form.get("fluency-words")),minimumPauseMs:Number(form.get("fluency-threshold")),pauses,reviewed:form.get("fluency-reviewed")==="on",singleSpeakerTurn:form.get("fluency-reviewed")==="on"}};
}
export function PilotFluencyFields({previous,disabled}:{previous?:FluencyEvidence;disabled:boolean}){
 const [enabled,setEnabled]=useState(Boolean(previous));
 return <fieldset className="pilot-sample" disabled={disabled}><legend>Medición descriptiva de fluidez (opcional)</legend><label className="pilot-check"><input type="checkbox" name="fluency-enabled" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/> Registrar medición del turno oral bajo un criterio de fluidez.</label>
 {enabled?<><p>El intervalo de la observación debe empezar y terminar en la voz del estudiante, sin turnos ajenos. Cuenta las palabras audibles, incluidas repeticiones léxicas; excluye sonidos de relleno no léxicos. Revisa el original completo. No uses los huecos de Whisper como pausas.</p>
 <label>Palabras audibles contadas<input type="number" name="fluency-words" required min={1} max={100000} step={1} defaultValue={previous?.words??""}/></label>
 <label>Umbral explícito para contabilizar una pausa (ms)<input type="number" name="fluency-threshold" required min={1} max={60000} step={1} defaultValue={previous?.minimumPauseMs??""}/></label>
 <label>Pausas silenciosas internas observadas · una por línea, inicio,fin (ms)<textarea name="fluency-pauses" maxLength={3000} defaultValue={previous?.pauses.map(p=>p.startMs+","+p.endMs).join("\n")??""} placeholder="Sin líneas si comprobaste que no hay pausas que alcancen tu umbral"/></label>
 <label className="pilot-check"><input type="checkbox" name="fluency-reviewed" required/> Escuché íntegramente el turno de un solo hablante identificado como estudiante; verifiqué recuento, límites y todas las pausas que alcanzan el umbral indicado.</label>
 <p className="pilot-muted">El cálculo describe esta ventana, no califica el nivel, no infiere velocidad de articulación y no se publica automáticamente.</p></>:null}
 {previous&&!enabled?<p className="pilot-muted">La revisión nueva omitirá la medición; la versión anterior queda conservada.</p>:null}</fieldset>;
}
export function FluencySummary({evidence:f}:{evidence:FluencyEvidence}){
 return <p className="pilot-muted">Medición manual: {f.words} palabras en {(f.windowMs/1000).toFixed(3)} s · {f.wordsPerMinute.toFixed(1)} palabras/min del turno · {f.pauseCount} pausas de al menos {f.minimumPauseMs} ms · {(f.pauseTimeMs/1000).toFixed(3)} s ({(100*f.pauseShare).toFixed(1)}% del intervalo). No es una calificación.</p>;
}
