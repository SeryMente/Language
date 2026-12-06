// Explicit human-reviewed acoustic evidence. No transcript gap, ASR word count,
 // voice activity inference, threshold of ability, or automatic grade.
export const FLUENCY_METHOD="reviewed-learner-turn-v1";
export const WORD_CONVENTION="audible-lexical-tokens-v1";
export class FluencyInvalid extends Error{}
const fail=(ok,message)=>{if(!ok)throw new FluencyInvalid(message);};
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const object=x=>x&&typeof x==="object"&&!Array.isArray(x);
export function normalizeFluencyEvidence(v){
 fail(object(v)&&v.method===FLUENCY_METHOD&&v.wordConvention===WORD_CONVENTION&&v.reviewed===true&&v.singleSpeakerTurn===true,"Confirma una medición manual de un turno del estudiante escuchado íntegramente.");
 fail(integer(v.words,1,100000)&&integer(v.minimumPauseMs,1,60000),"Conteo de palabras o umbral de pausa inválido.");
 fail(Array.isArray(v.pauses)&&v.pauses.length<=100,"Registra hasta 100 pausas internas observadas en el original.");
 const pauses=v.pauses.map(p=>{
  fail(object(p)&&integer(p.startMs,0,86400000)&&integer(p.endMs,p.startMs+1,86400000)&&p.endMs-p.startMs>=v.minimumPauseMs,"Pausa no delimitada o inferior al umbral declarado.");
  return{startMs:p.startMs,endMs:p.endMs};
 }).sort((a,b)=>a.startMs-b.startMs||a.endMs-b.endMs);
 fail(pauses.every((p,i)=>i===0||p.startMs>pauses[i-1].endMs),"Las pausas contiguas deben unirse; no se permite solapamiento ni duplicado.");
 return{method:FLUENCY_METHOD,wordConvention:WORD_CONVENTION,words:v.words,minimumPauseMs:v.minimumPauseMs,pauses,reviewed:true,singleSpeakerTurn:true};
}
export function projectFluencyEvidence(raw,observation,area,targetLanguage){
 const v=normalizeFluencyEvidence(raw),o=observation;
 fail(area?.taxonomy==="fluency"&&area.id===o.areaId&&typeof targetLanguage==="string"&&o.language===targetLanguage&&o.speaker==="student"&&o.attribution==="teacher-reviewed"&&o.quality==="adequate"&&o.coverage==="complete"&&o.modality==="oral"&&o.independent===true&&o.help!=="unknown","La medición requiere un criterio de fluidez y un turno oral independiente, completo y atribuido mediante escucha docente.");
 fail(integer(o.startMs,0,86400000)&&integer(o.endMs,o.startMs+1,86400000),"Ventana temporal no acreditada.");
 const windowMs=o.endMs-o.startMs;
 fail(v.minimumPauseMs<=windowMs,"El umbral de pausa excede la ventana revisada.");
 fail(v.pauses.every(p=>p.startMs>o.startMs&&p.endMs<o.endMs),"Las pausas deben ser internas al turno; no incluyas silencios iniciales, finales ni turnos ajenos.");
 const pauseTimeMs=v.pauses.reduce((n,p)=>n+p.endMs-p.startMs,0);
 fail(pauseTimeMs<windowMs,"El tiempo de pausas no puede ocupar todo el turno con palabras.");
 return{...v,windowMs,pauseCount:v.pauses.length,pauseTimeMs,wordsPerMinute:v.words*60000/windowMs,pauseShare:pauseTimeMs/windowMs,scope:"private-descriptive-not-scored"};
}
// Only independently eligible observations of a common comparison cohort, using
// the exact same measurement convention and pause threshold, appear together.
// Do not pool observations or produce a synthetic fluency score.
export function comparableFluency(input,result){
 const eligible=new Map(result.trace.observations.filter(x=>x.status==="eligible").map(x=>[x.id,x]));
 const groups=new Map();
 // Follow-up points must also have an accepted transition in the same cohort.
 // Eligible-but-ambiguous or superseded interventions are not longitudinal evidence.
 const transitions=new Set((result.trace.transitions??[]).filter(t=>["success","failure"].includes(t.status)).map(t=>JSON.stringify([t.cohort,t.productionId])));
 for(const o of input.observations){
  const f=o.fluencyEvidence,t=eligible.get(o.id);
  if(!f||!t||f.scope!=="private-descriptive-not-scored"||((o.phase??"base")!=="base"&&!transitions.has(JSON.stringify([t.cohort,o.productionId]))))continue;
  const key=JSON.stringify([t.cohort,f.method,f.wordConvention,f.minimumPauseMs]);
  const group=groups.get(key)??{cohort:t.cohort,areaId:o.areaId,thresholdMs:f.minimumPauseMs,points:[]};
  group.points.push({id:o.id,order:o.order,phase:o.phase??"base",windowMs:f.windowMs,words:f.words,wordsPerMinute:f.wordsPerMinute,pauseCount:f.pauseCount,pauseTimeMs:f.pauseTimeMs,pauseShare:f.pauseShare});
  groups.set(key,group);
 }
 return [...groups.values()].map(g=>({...g,points:g.points.sort((a,b)=>a.order-b.order||a.id.localeCompare(b.id))})).sort((a,b)=>a.cohort.localeCompare(b.cohort)||a.thresholdMs-b.thresholdMs);
}
