import {randomUUID} from "node:crypto";
import {appendD02,listD02,readPilotLanguageOriginal} from "./pilot-drive";
import {D02Invalid,D02Conflict,normalizeD02} from "./d02-review.mjs";
import {audioExtension,buildLanguageResult,attemptFor,LEGACY_LANGUAGE_VERSIONS} from "./pilot-language-core.mjs";
import {transcribe,analyze} from "./groq";
import type {Criterion,Segment} from "./domain";
type Source={id:string;sessionId:string;sha256:string;durationMs:number;sizeBytes:number;mimeType:string;kind:string};
type ReviewSegment={id:string;startMs:number;endMs:number;text:string;speaker:Segment["speaker"]};
type Attempt={id:string;request:{kind:string;goalId:string;operation:string;sourceId:string;reviewId:string|null;rubricId:string|null;blockIndex?:number};payload:{claim:string;operation:string;source:Source;algorithmVersion?:string;reviewId?:string;criteria?:{id:string;criterion:string;approvedCriterion:string}[];objectives?:string[];block?:{segmentIds:string[];contextIds:string[]}}};
export async function executePilotLanguage(studentId:string,input:unknown){
 if(process.env.ABDF_PILOT_LANGUAGE_ENABLED!=="1"||!process.env.GROQ_API_KEY)throw new D02Invalid("Procesamiento externo no habilitado; conserva y revisa los originales.");
 const request=normalizeD02(input);
 if(request.kind!=="language-request")throw new D02Invalid("Solicitud externa inválida.");
 const claim=randomUUID(),started=await appendD02(studentId,request,{claim}),attempt=started.event as unknown as Attempt;
 // Only the server invocation that actually committed its random claim may call Groq.
 // Replays and racing callers never resend evidence.
 if(attempt.payload.claim!==claim)return{...started,execution:"existing"};
 let raw:unknown,error:string|undefined;
 try{
  const current=await listD02(studentId);
  if(current.goal?.id!==request.goalId)throw new D02Conflict("Objetivo cambió.");
  const last=attemptFor(current.language,request,attempt.payload.algorithmVersion??(request.operation==="transcribe"?LEGACY_LANGUAGE_VERSIONS.transcribe:LEGACY_LANGUAGE_VERSIONS.analyze));
  if(last?.id!==attempt.id)throw new D02Conflict("Intento sustituido.");
  const bytes=await readPilotLanguageOriginal(studentId,attempt.payload.source);
  if(request.operation==="transcribe"){
   const extension=audioExtension(attempt.payload.source.mimeType);
   if(!extension)throw new D02Conflict("Formato de original no admitido.");
   raw=await transcribe(bytes,"original."+extension,attempt.payload.source.mimeType,null);
  }else{
   const reviewed=current.language.find((e:{id:string})=>e.id===request.reviewId);
   if(!reviewed||current.rubric?.id!==request.rubricId)throw new D02Conflict("Revisión o rúbrica cambió.");
   const newer=current.language.filter((e:{request:{kind:string;resultId?:string}})=>e.request.kind==="language-review"&&e.request.resultId===reviewed.request.resultId).at(-1);
   if(newer?.id!==reviewed.id)throw new D02Conflict("Revisión de transcripción cambió.");
   const block=attempt.payload.block;if(!block)throw new D02Conflict("Bloque no acreditado.");
   const segmentsFor=(ids:string[]):Segment[]=>reviewed.payload.segments.filter((s:ReviewSegment)=>s.speaker==="student"&&ids.includes(s.id)).map((s:ReviewSegment)=>({id:s.id,start:s.startMs/1000,end:s.endMs/1000,text:s.text,speaker:s.speaker}));
   const segments=segmentsFor(block.segmentIds),contextSegments=segmentsFor(block.contextIds);
   if(segments.length!==block.segmentIds.length||contextSegments.length!==block.contextIds.length)throw new D02Conflict("Cobertura de bloque cambió.");
   // Only the approved criterion descriptions are supplied; no new scales or weighting.
   const criteria:Criterion[]=(attempt.payload.criteria??[]).map(c=>({id:c.id,title:c.criterion,definition:c.approvedCriterion,priority:"sin prioridad asignada",unit:"evidencia textual revisable"}));
   raw=await analyze({objectives:attempt.payload.objectives??[],interests:[],criteria,segments,contextSegments,task:"Bloque de producción oral revisada; sugerencias privadas para el docente"});
  }
  try{buildLanguageResult(attempt,raw,current.language);}catch{error="invalid-output";}
 }catch(e){error=e instanceof D02Conflict?"source-changed":"provider-failed";}
 const current=await listD02(studentId);
 if(!error){
  const source=current.sources.find((s:Source)=>s.id===attempt.payload.source.id),expected=attempt.payload.source;
  if(!source||["id","sessionId","sha256","durationMs","sizeBytes","mimeType","kind"].some(k=>source[k as keyof Source]!==expected[k as keyof Source]))error="source-changed";
  if(request.operation==="analyze"){
   const review=current.language.find((e:{id:string})=>e.id===request.reviewId);
   const latestReview=review&&current.language.filter((e:{request:{kind:string;resultId?:string}})=>e.request.kind==="language-review"&&e.request.resultId===review.request.resultId).at(-1);
   if(current.rubric?.id!==request.rubricId||latestReview?.id!==request.reviewId)error="source-changed";
  }
 }
 const finished=await appendD02(studentId,{kind:"language-result",requestId:randomUUID(),expectedHead:current.head,goalId:request.goalId,confirm:true,attemptId:attempt.id},{claim,...(error?{error}:{raw})});
 return{...finished,execution:"finished"};
}
