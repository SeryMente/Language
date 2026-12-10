"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import type {LanguageEvent} from "./PilotLanguagePanel";
const PAGE_SIZE=24;
type Speaker="student"|"teacher"|"unknown";
type Assignment={segmentId:string;speaker:Speaker;text:string};
type Draft={baseId:string|null;values:Assignment[]};
const clock=(ms:number)=>{const s=Math.floor(ms/1000);return Math.floor(s/60)+":"+String(s%60).padStart(2,"0")+"."+String(ms%1000).padStart(3,"0");};
// One in-memory draft per selected original. Only the visible page is mounted;
// all assignments are submitted together against the exact review version.
// No browser persistence of private transcripts and no inferred speaker.
export function PilotTranscriptReview({result,review,activeIds,disabled,seek,onDirty,onSave}:{result:LanguageEvent;review?:LanguageEvent;activeIds:string[];disabled:boolean;seek:(ms:number)=>void;onDirty:(value:boolean)=>void;onSave:(fields:Record<string,unknown>)=>Promise<boolean>}){
 const segments=result.payload.segments??[];
 const baseId=review?.id??null;
 const initial=useMemo(()=>{const prior=new Map((review?.payload.segments??[]).map(s=>[s.id,s]));return (result.payload.segments??[]).map(s=>({segmentId:s.id,speaker:prior.get(s.id)?.speaker??s.speaker,text:prior.get(s.id)?.text??s.text}));},[result,review]);
 const [draft,setDraft]=useState<Draft|null>(null),[page,setPage]=useState(0),[confirmed,setConfirmed]=useState(false);
 const pendingLocate=useRef<string|null>(null);
 const values=draft?.values??initial,stale=Boolean(draft&&draft.baseId!==baseId);
 const pages=Math.max(1,Math.ceil(segments.length/PAGE_SIZE)),currentPage=Math.min(page,pages-1),offset=currentPage*PAGE_SIZE;
 const unknown=values.filter(s=>s.speaker==="unknown").length;
 const invalid=values.some(s=>!s.text.trim()||s.text.length>2000)||values.reduce((n,s)=>n+s.text.length,0)>180000;
 const edit=(index:number,patch:Partial<Assignment>)=>{
  setDraft(old=>({baseId:old?old.baseId:baseId,values:(old?.values??initial).map((s,i)=>i===index?{...s,...patch}:s)}));setConfirmed(false);onDirty(true);
 };
 const discard=()=>{setDraft(null);setConfirmed(false);onDirty(false);};
 const scrollTo=(id:string)=>document.getElementById("pilot-language-segment-"+id)?.scrollIntoView({block:"nearest"});
 useEffect(()=>{if(pendingLocate.current){scrollTo(pendingLocate.current);pendingLocate.current=null;}},[currentPage]);
 const locate=()=>{const id=activeIds[0],index=segments.findIndex(s=>s.id===id);if(index<0)return;const target=Math.floor(index/PAGE_SIZE);if(target===currentPage)scrollTo(id);else{pendingLocate.current=id;setPage(target);}};
 return <form className="pilot-exchange-form" onSubmit={async e=>{e.preventDefault();if(disabled||stale||invalid||!confirmed)return;const ok=await onSave({kind:"language-review",operation:"transcribe",resultId:result.id,baseId,reviewed:true,assignments:values});if(ok)discard();}}>
 <p>Escucha cada segmento. Corrige el texto sin modificar las marcas temporales; conserva sin atribuir lo que no puedas identificar.</p>
 <div className="pilot-actions"><span className="pilot-muted">{activeIds.length===0?"Posición sin segmento temporizado confirmado.":activeIds.length===1?"Un segmento en la posición actual.":activeIds.length+" segmentos coinciden con la posición actual; no se deduce quién habla."}</span><button type="button" className="button-secondary" disabled={!activeIds.length} onClick={locate}>Ubicar segmento actual</button></div>
 <p className="pilot-muted" role="status">{segments.length} segmentos · {unknown} sin atribuir. {draft?"Cambios de revisión sin guardar.":"Sin cambios de texto o atribución pendientes."}</p>
 {stale?<p role="alert" className="notice">La revisión conservada cambió en otra consulta. No se sobrescribirá. Descarta este borrador para cargar la revisión vigente.</p>:null}
 {pages>1?<nav className="pilot-actions" aria-label="Páginas de transcripción"><button className="button-secondary" type="button" disabled={currentPage===0||disabled} onClick={()=>setPage(p=>p-1)}>Anterior</button><label>Página <select aria-label="Página de transcripción" value={currentPage} disabled={disabled} onChange={e=>setPage(Number(e.target.value))}>{Array.from({length:pages},(_,i)=><option key={i} value={i}>{i+1} de {pages}</option>)}</select></label><button className="button-secondary" type="button" disabled={currentPage===pages-1||disabled} onClick={()=>setPage(p=>p+1)}>Siguiente</button><span className="pilot-muted">Segmentos {offset+1}–{Math.min(offset+PAGE_SIZE,segments.length)}</span></nav>:null}
 {segments.slice(offset,offset+PAGE_SIZE).map((s,i)=>{const v=values[offset+i],current=activeIds.includes(s.id);return <article key={s.id} id={"pilot-language-segment-"+s.id} data-audio-current={current?"true":undefined} aria-current={current?"true":undefined} className="pilot-sample"><button type="button" className="button-secondary" onClick={()=>seek(s.startMs)}>{clock(s.startMs)}–{clock(s.endMs)} · Escuchar</button>{current?<strong className="pilot-transcript-position">Posición actual del audio</strong>:null}<p className="pilot-muted">Whisper: {s.text}</p><label>Texto revisado<textarea name={"text-"+s.id} value={v.text} required maxLength={2000} disabled={disabled||stale} onChange={e=>edit(offset+i,{text:e.target.value})}/></label><label>Hablante<select name={"speaker-"+s.id} value={v.speaker} disabled={disabled||stale} onChange={e=>edit(offset+i,{speaker:e.target.value as Speaker})}><option value="unknown">Sin atribuir</option><option value="student">Estudiante</option><option value="teacher">Docente</option></select></label></article>;})}
 {invalid?<p role="alert">Hay texto vacío o fuera de los límites de revisión; comprueba todas las páginas.</p>:null}
 <label className="pilot-check"><input name="reviewed" type="checkbox" required checked={confirmed} disabled={disabled||stale} onChange={e=>{setConfirmed(e.target.checked);if(e.target.checked){if(!draft)setDraft({baseId,values});onDirty(true);}else if(!draft)onDirty(false);}}/> Revisé todos los segmentos y escuché el original.</label>
 <div className="pilot-actions"><button className="button-primary" disabled={disabled||stale||invalid||!confirmed}>Conservar revisión docente</button>{draft||confirmed?<button className="button-secondary" type="button" disabled={disabled} onClick={discard}>Descartar cambios de revisión</button>:null}</div>
 </form>;
}
