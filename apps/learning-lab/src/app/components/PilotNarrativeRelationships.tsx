"use client";
import {useState} from "react";
import {TAXONOMY} from "@/lib/d02-taxonomy.mjs";
export type NarrativePair={narrativeCohort:string;supportCohort:string;narrativeCriterion:string;supportCriterion:string;supportTaxonomy:keyof typeof TAXONOMY;productionCount:number};
export function relationshipFormFields(form:FormData,pairs:NarrativePair[]){
 const selected=form.getAll("relationship");
 if(!selected.length)return {};
 if(selected.length>6)throw Error("Selecciona como máximo seis relaciones.");
 return{relationships:selected.map(v=>{const i=Number(v),p=Number.isInteger(i)?pairs[i]:null;if(!p)throw Error("Relación no acreditada.");return{narrativeCohort:p.narrativeCohort,supportCohort:p.supportCohort,interpretation:form.get("relationship-note-"+i),limitations:form.get("relationship-limits-"+i)};})};
}
function RelationFields({pair,index,disabled}:{pair:NarrativePair;index:number;disabled:boolean}){
 const [selected,setSelected]=useState(false);
 return <article className="pilot-sample"><strong>{pair.narrativeCriterion} ↔ {pair.supportCriterion}</strong><p>{TAXONOMY[pair.supportTaxonomy].label} · {pair.productionCount} {pair.productionCount===1?"producción basal coobservada":"producciones basales coobservadas"}</p><label className="pilot-check"><input name="relationship" type="checkbox" value={index} checked={selected} disabled={disabled} onChange={e=>setSelected(e.target.checked)}/> Compartir interpretación revisada de esta relación.</label>{selected?<><label>Interpretación docente<textarea name={"relationship-note-"+index} maxLength={800} required disabled={disabled}/></label><label>Límites de lo observado<textarea name={"relationship-limits-"+index} maxLength={600} required disabled={disabled}/></label></>:null}</article>;
}
export function PilotNarrativeRelationships({pairs,disabled}:{pairs:NarrativePair[];disabled:boolean}){
 if(!pairs.length)return null;
 return <details className="pilot-sample"><summary>Relaciones de la narración con otras dimensiones (opcional)</summary><p>Elige hasta seis relaciones de producciones comparables coobservadas. Selecciona también ambos grupos arriba. Explica qué contribución o dificultad observaste y sus límites; coincidir en un intervalo no prueba causalidad.</p>{pairs.map((p,i)=><RelationFields key={JSON.stringify([p.narrativeCohort,p.supportCohort])} pair={p} index={i} disabled={disabled}/>)}</details>;
}
