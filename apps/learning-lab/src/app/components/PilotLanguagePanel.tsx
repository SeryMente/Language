"use client";
import {useEffect,useRef,useState} from "react";
import {partitionReviewedSegments,activeTranscriptSegments} from "@/lib/pilot-language-blocks.mjs";
import {PilotTranscriptReview} from "./PilotTranscriptReview";
type Segment={id:string;startMs:number;endMs:number;text:string;speaker:"student"|"teacher"|"unknown"};
type Finding={id:string;criterionId:string;segmentId:string;observed:string;suggested:string;explanation:string;timeMs:number};
type Lesson={id:string;title:string;description:string;criterionIds:string[];successMeasure:string};
export type LanguageEvent={id:string;request:{kind:string;operation?:string;sourceId?:string;reviewId?:string|null;rubricId?:string|null;attemptId?:string;resultId?:string;blockIndex?:number};payload:{status:string;operation?:string;model?:string;algorithmVersion?:string;inputSha256?:string;source?:{id:string;sha256:string};segments?:Segment[];findings?:Finding[];lessons?:Lesson[];summary?:string;teacherNote?:string;code?:string}};
type AnalysisDraft={resultId:string;baseId:string|null;findings:string[];lessons:string[];note:string;confirmed:boolean};
type Source={id:string;title:string;kind:string;durationMs:number;mimeType?:string};
type State={head:string;goal:{id:string}|null;rubric:{id:string}|null;sources:Source[];language:LanguageEvent[];languageEnabled:boolean};
const clock=(ms:number)=>{const s=Math.floor(ms/1000);return Math.floor(s/60)+":"+String(s%60).padStart(2,"0")+"."+String(ms%1000).padStart(3,"0")};
function LanguageRequestForm({operation,last,result,sourceId,reviewId,rubricId,blockIndex,disabled,enabled,onRequest}:{operation:"transcribe"|"analyze";last?:LanguageEvent;result?:LanguageEvent;sourceId:string;reviewId?:string;rubricId?:string;blockIndex?:number;disabled:boolean;enabled:boolean;onRequest:(fields:Record<string,unknown>)=>Promise<boolean>}){
 if(result?.payload.status==="completed")return null;
 return <form key={JSON.stringify([sourceId,operation,reviewId??null,rubricId??null,blockIndex??null,last?.id??null])} className="pilot-exchange-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void onRequest({kind:"language-request",operation,sourceId,reviewId:operation==="analyze"?reviewId:null,rubricId:operation==="analyze"?rubricId:null,authorizationReference:f.get("authorizationReference"),externalProcessing:f.get("externalProcessing")==="on",supersedes:last?.id??null,retryConfirmed:last?f.get("retry")==="on":false,...(operation==="analyze"?{blockIndex}:{})});}}>
 {last?<p className="notice">{result?.payload.status==="failed"?"El intento anterior falló.":"Intento reservado sin resultado confirmado."} Un nuevo intento puede volver a enviar datos al proveedor; no se reintenta automáticamente.</p>:null}
 <div className="field"><label>Referencia de la autorización específica<textarea name="authorizationReference" required minLength={3} maxLength={400} disabled={disabled||!enabled}/></label></div>
 <label className="pilot-check"><input type="checkbox" name="externalProcessing" required disabled={disabled||!enabled}/> Acredito permiso vigente de los participantes para enviar {operation==="transcribe"?"este original de audio":"solo los segmentos textuales atribuidos al estudiante y los criterios"} a Groq.</label>
 {last?<label className="pilot-check"><input type="checkbox" name="retry" required disabled={disabled||!enabled}/> Confirmo expresamente un nuevo intento.</label>:null}
 <button className="button-primary" disabled={disabled||!enabled}>{operation==="transcribe"?"Transcribir original con Whisper":"Solicitar análisis lingüístico privado"}</button>
 </form>;
}
export function PilotLanguagePanel({state,disabled,onBusy,onRefresh}:{state:State;disabled:boolean;onBusy:(value:boolean)=>void;onRefresh:()=>Promise<void>}){
 const [sourceId,setSourceId]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[blockIndex,setBlockIndex]=useState(0);
 const audio=useRef<HTMLAudioElement|null>(null),lock=useRef(false);
 const [transcriptDirty,setTranscriptDirty]=useState(false),[analysisDraft,setAnalysisDraft]=useState<AnalysisDraft|null>(null);
 const hasLocalReview=transcriptDirty||Boolean(analysisDraft);
 useEffect(()=>{if(!hasLocalReview)return;const protect=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};window.addEventListener("beforeunload",protect);return()=>window.removeEventListener("beforeunload",protect);},[hasLocalReview]);
 const [playback,setPlayback]=useState<{sourceId:string;resultId:string;ids:string[]}|null>(null);
 const source=state.sources.find(s=>s.id===sourceId),events=state.language??[];
 const latest=(operation:string,reviewId:string|null,rubricId:string|null,index:number|null=null)=>events.filter(e=>e.request.kind==="language-request"&&e.request.operation===operation&&e.request.sourceId===sourceId&&(e.request.reviewId??null)===reviewId&&(e.request.rubricId??null)===rubricId&&(e.request.blockIndex??null)===index).at(-1);
 const outcome=(a:LanguageEvent|undefined)=>events.find(e=>e.request.kind==="language-result"&&e.request.attemptId===a?.id);
 const reviewed=(r:LanguageEvent|undefined)=>events.filter(e=>e.request.kind==="language-review"&&e.request.resultId===r?.id).at(-1);
 const trans=latest("transcribe",null,null),transResult=outcome(trans),transReview=reviewed(transResult);
 const blocks=transReview?.payload.segments?partitionReviewedSegments(transReview.payload.segments):[];
 const selectedBlock=blocks[Math.min(blockIndex,Math.max(0,blocks.length-1))];
 const analysis=latest("analyze",transReview?.id??null,state.rubric?.id??null,selectedBlock?.index??null),analysisResult=outcome(analysis),analysisReview=reviewed(analysisResult);
 // A draft belongs to the exact result and its previous review, never a new block.
 const analysisBase=analysisReview?.id??null;
 const analysisStale=Boolean(analysisDraft&&(analysisDraft.resultId!==analysisResult?.id||analysisDraft.baseId!==analysisBase));
 const analysisForm=analysisDraft&&!analysisStale?analysisDraft:{resultId:analysisResult?.id??"",baseId:analysisBase,findings:analysisReview?.payload.findings?.map(x=>x.id)??[],lessons:analysisReview?.payload.lessons?.map(x=>x.id)??[],note:analysisReview?.payload.teacherNote??"",confirmed:false};
 const updateAnalysis=(patch:Partial<Pick<AnalysisDraft,"findings"|"lessons"|"note"|"confirmed">>)=>{
  if(disabled||busy||analysisStale||!analysisResult)return;
  setAnalysisDraft({...analysisForm,confirmed:false,...patch});
 };
 const discardAnalysis=()=>{setAnalysisDraft(null);setError("");setNotice("Borrador local de análisis descartado; las revisiones conservadas no cambiaron.");};
 const blockResults=blocks.map(b=>outcome(latest("analyze",transReview?.id??null,state.rubric?.id??null,b.index)));
 const completedBlocks=blockResults.filter(r=>r?.payload.status==="completed").length,reviewedBlocks=blockResults.filter(r=>Boolean(reviewed(r))).length;
 const send=async(fields:Record<string,unknown>)=>{
  if(disabled||busy||lock.current||!state.goal)return false;
  let saved=false;
  lock.current=true;setBusy(true);onBusy(true);setError("");setNotice("");
  try{const r=await fetch("/api/d02/language",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",cache:"no-store",body:JSON.stringify({requestId:crypto.randomUUID(),expectedHead:state.head,goalId:state.goal.id,confirm:true,...fields})});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.error||"No se confirmó el procesamiento.");saved=true;setNotice(d.event?.payload?.status==="failed"?"El intento falló; el original y la reserva siguen conservados.":d.execution==="existing"?"Intento existente; no se volvió a enviar evidencia.":"Registro privado recuperado.");}
  catch(e){setError(e instanceof Error?e.message:"No se confirmó el intento.");}
  finally{try{await onRefresh();}finally{lock.current=false;setBusy(false);onBusy(false);}}
  return saved;
 };
 const activeIds=playback?.sourceId===sourceId&&playback?.resultId===transResult?.id?playback?.ids??[]:[];
 const syncPosition=(media:HTMLAudioElement)=>{
  if(media!==audio.current||!transResult?.payload.segments)return;
  const ids=activeTranscriptSegments(transResult.payload.segments,media.currentTime*1000) as string[];
  setPlayback(old=>old?.sourceId===sourceId&&old.resultId===transResult.id&&old.ids.length===ids.length&&old.ids.every((id,i)=>id===ids[i])?old:{sourceId,resultId:transResult.id,ids});
 };
 const seek=(ms:number)=>{if(audio.current){audio.current.currentTime=ms/1000;syncPosition(audio.current);void audio.current.play().catch(()=>{});}};


 return <details className="pilot-sample"><summary>Transcripción y análisis lingüístico</summary>
 <p>Procesamiento privado, con autorización específica por operación. El texto de Whisper no acredita hablante, desempeño ni pronunciación sin revisión.</p>
 {!state.languageEnabled?<p className="notice">Procesamiento externo desactivado. Los originales y las revisiones guardadas pueden consultarse sin Groq.</p>:null}
 {busy?<p role="status">Verificando y conservando el intento…</p>:null}{error?<p className="notice error" role="alert">{error}</p>:null}{notice?<p role="status">{notice}</p>:null}
 {analysisStale&&analysisDraft?<div className="notice" role="status"><p>La base de la revisión lingüística cambió. El borrador local se conserva, pero no puede guardarse sobre una revisión distinta.</p><label>Interpretación pendiente del borrador<textarea readOnly value={analysisDraft.note}/></label><p>{analysisDraft.findings.length} hallazgos y {analysisDraft.lessons.length} lecciones seleccionados en la base anterior.</p><button type="button" className="button-secondary" disabled={busy} onClick={discardAnalysis}>Descartar borrador de análisis</button></div>:null}
 <div className="field"><label>Original acreditado<select value={sourceId} onChange={e=>{if(analysisDraft){setError("Conserva o descarta el borrador de análisis antes de cambiar de original.");return;}if(transcriptDirty&&transResult?.payload.status==="completed"){setError("Conserva o descarta los cambios de transcripción antes de cambiar de original.");return;}setTranscriptDirty(false);setSourceId(e.target.value);setPlayback(null);setBlockIndex(0);setNotice("");setError("");}} disabled={busy}><option value="">Selecciona…</option>{state.sources.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label></div>
 {source?<><audio key={source.id} ref={audio} controls preload="metadata" aria-label="Escuchar original seleccionado" onTimeUpdate={e=>syncPosition(e.currentTarget)} onSeeking={e=>syncPosition(e.currentTarget)} onSeeked={e=>syncPosition(e.currentTarget)} onLoadedMetadata={e=>syncPosition(e.currentTarget)} onEmptied={()=>setPlayback(null)} onError={()=>setPlayback(null)} onEnded={()=>setPlayback(null)} src={(source.kind==="practice-original"?"/api/practice/audio/":"/api/history/audio/")+encodeURIComponent(source.id)}/>
 <LanguageRequestForm operation="transcribe" last={trans} result={transResult} sourceId={sourceId} disabled={disabled||busy} enabled={state.languageEnabled} onRequest={send}/>
 {transResult?.payload.status==="completed"?<><h4>Transcripción original conservada</h4><p className="pilot-muted">Modelo: {transResult.payload.model??"No registrado"} · Contrato: {transResult.payload.algorithmVersion??"Registro anterior sin versión explícita"}</p>{transResult.payload.segments?.length?<PilotTranscriptReview key={transResult.id} result={transResult} review={transReview} activeIds={activeIds} disabled={disabled||busy} seek={seek} onDirty={setTranscriptDirty} onSave={send}/>:<p>Whisper no identificó habla temporizada; no se genera análisis.</p>}</>:null}
 {transReview?.payload.segments?.some(s=>s.speaker==="student")&&state.rubric?<><h4>Interpretación lingüística</h4><p>La IA propone hallazgos vinculados a citas revisadas. No puntúa, inventa oportunidades ni publica.</p><p role="status">{completedBlocks}/{blocks.length} bloques analizados · {reviewedBlocks}/{blocks.length} revisados. La cobertura solo es completa cuando todos los bloques están revisados.</p><label>Bloque de evidencia<select value={selectedBlock?.index??0} disabled={busy} onChange={e=>{if(analysisDraft){setError("Conserva o descarta el borrador de análisis antes de cambiar de bloque.");return;}setBlockIndex(Number(e.target.value));}}>{blocks.map(b=><option value={b.index} key={b.index}>Bloque {b.index+1}/{b.total} · {clock(b.startMs)}–{clock(b.endMs)}{reviewed(blockResults[b.index])?" · revisado":blockResults[b.index]?.payload.status==="completed"?" · por revisar":""}</option>)}</select></label>{selectedBlock?<LanguageRequestForm operation="analyze" last={analysis} result={analysisResult} sourceId={sourceId} reviewId={transReview.id} rubricId={state.rubric.id} blockIndex={selectedBlock.index} disabled={disabled||busy} enabled={state.languageEnabled} onRequest={send}/>:null}
 {analysisResult?.payload.status==="completed"&&!analysisStale?<form key={analysisResult.id} className="pilot-exchange-form" onSubmit={async e=>{e.preventDefault();if(disabled||busy||analysisStale||!analysisForm.confirmed||!analysisForm.note.trim())return;const saved=await send({kind:"language-review",operation:"analyze",resultId:analysisForm.resultId,baseId:analysisForm.baseId,acceptedFindings:analysisForm.findings,acceptedLessons:analysisForm.lessons,teacherNote:analysisForm.note,reviewed:true});if(saved)setAnalysisDraft(null);}}>
 <p className="pilot-muted">Modelo: {analysisResult.payload.model??"No registrado"} · Contrato: {analysisResult.payload.algorithmVersion??"Registro anterior sin versión explícita"}</p>
 <p>{analysisResult.payload.summary}</p>
 {analysisResult.payload.findings?.map(f=><article key={f.id} className="pilot-sample"><label className="pilot-check"><input type="checkbox" name="finding" value={f.id} checked={analysisForm.findings.includes(f.id)} onChange={e=>updateAnalysis({findings:e.target.checked?[...analysisForm.findings,f.id]:analysisForm.findings.filter(id=>id!==f.id)})} disabled={disabled||busy}/> Conservar hallazgo revisado</label><button type="button" className="button-secondary" onClick={()=>seek(f.timeMs)}>Escuchar {clock(f.timeMs)}</button><blockquote>{f.observed}</blockquote><p>{f.explanation}</p><p>{f.suggested}</p></article>)}
 {analysisResult.payload.lessons?.map(l=><article key={l.id} className="pilot-sample"><label className="pilot-check"><input type="checkbox" name="lesson" value={l.id} checked={analysisForm.lessons.includes(l.id)} onChange={e=>updateAnalysis({lessons:e.target.checked?[...analysisForm.lessons,l.id]:analysisForm.lessons.filter(id=>id!==l.id)})} disabled={disabled||busy}/> Considerar {l.title}</label><p>{l.description}</p><p>{l.successMeasure}</p></article>)}
 <label>Interpretación docente<textarea name="teacherNote" required maxLength={1500} value={analysisForm.note} onChange={e=>updateAnalysis({note:e.target.value})} disabled={disabled||busy}/></label><label className="pilot-check"><input name="reviewed" type="checkbox" required checked={analysisForm.confirmed} onChange={e=>updateAnalysis({confirmed:e.target.checked})} disabled={disabled||busy}/> Revisé cada propuesta; las seleccionadas son evidencia cualitativa, no puntuaciones.</label><button className="button-primary" disabled={disabled||busy||!analysisForm.confirmed||!analysisForm.note.trim()}>Conservar análisis revisado</button>{analysisDraft?<button type="button" className="button-secondary" disabled={busy} onClick={discardAnalysis}>Descartar borrador de análisis</button>:null}</form>:null}
 </>:null}</>:null}
 </details>;
}
