
/** Local draft import is only a UI prefill. Never trust its review, score, IDs or authorization. */
const need=(ok,msg)=>{if(!ok)throw new Error(msg);};
const obj=x=>x&&typeof x==="object"&&!Array.isArray(x);
const sha=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
const ref=x=>typeof x==="string"&&/^[A-Za-z0-9_-]{5,200}$/.test(x);
const text=(x,max)=>typeof x==="string"&&x.trim().length>0&&x.trim().length<=max;
const number=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const norm=x=>String(x??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
const code=x=>["es","espanol","spanish","es-mx","es-es"].includes(norm(x))?"es":["en","ingles","english","en-us","en-gb"].includes(norm(x))?"en":null;
const sameArea=(a,b)=>["id","criterion","exercise","relevance","practiceUtility"].every(k=>a[k]===b[k]);
const unique=(a,k)=>new Set(a.map(x=>x[k])).size===a.length;
/** No network, mutations, credential reads, or automatic confirmation. */
export function localDraftProposals(file,state){
 need(obj(file)&&file.schema==="abdf-private-d02-draft/v1"&&file.publication===false,"Se requiere un borrador privado D02, no un informe publicado.");
 need(["packetSha256","sourceReceiptSha256","goalSourceSha256","rubricSha256","kernelSha256","adapterSha256"].every(k=>sha(file[k])),"Faltan huellas del borrador local.");
 need(file.attestation?.privateDraftOnly===true&&file.attestation?.teacherRoleAttested===true&&file.attestation?.approved===true&&file.attestation.rubricSha256===file.rubricSha256&&file.attestation.goalSourceSha256===file.goalSourceSha256,"El archivo no corresponde a un borrador local ratificado.");
 const draft=file.draft,input=draft?.input;
 need(draft?.status==="PRIVATE_DRAFT_TEACHER_REVIEW_REQUIRED"&&draft.publication===false&&obj(input),"El archivo no contiene una entrada D02 privada.");
 const g=state?.goal,rb=state?.rubric;
 need(g&&rb&&sha(state.head)&&ref(g.id)&&ref(rb.id)&&code(g.targetLanguage)==="es","Se requiere objetivo en español y rúbrica vigentes.");
 need(input.goal?.id==="private-local-goal-"+file.goalSourceSha256.slice(0,16)&&input.rubric?.id==="private-local-rubric-"+file.rubricSha256.slice(0,16)&&input.rubric?.goalId===input.goal.id&&input.rubric?.goalVersion===input.goal.version&&input.rubric?.scale==="binary-reviewed-opportunity"&&input.goal.targetLanguage==="es","El objetivo o rúbrica local no corresponde al archivo.");
 const localAreas=input.rubric.areas,active=rb.payload?.areas;
 need(Array.isArray(localAreas)&&Array.isArray(active)&&localAreas.length>0&&localAreas.length===active.length&&unique(localAreas,"id")&&unique(active,"id")&&localAreas.every(a=>active.some(b=>sameArea(a,b))),"La rúbrica activa no coincide con los criterios locales; revisa primero la rúbrica. No se activará por importación.");
 const raw=file.rawObservations,cooked=input.observations,sources=input.sources;
 need(Array.isArray(raw)&&Array.isArray(cooked)&&raw.length>0&&raw.length<=100&&raw.length===cooked.length&&unique(raw,"id")&&unique(cooked,"id")&&Array.isArray(sources)&&unique(sources,"id"),"Observaciones locales vacías, duplicadas o incompatibles.");
 need(Array.isArray(state.sources),"No se recuperaron originales verificados.");
 const proposals=[],rejected=[];
 for(const v of raw){
  try{
   const o=cooked.find(x=>x.id===v.id);
   need(o&&obj(v)&&ref(v.id)&&o.clipId===v.clipId&&o.phase==="base"&&o.audioReviewed===true&&v.audioReviewed===true&&o.reviewedBy==="local-teacher-attestation-not-authenticated","No coincide la observación local.");
   need(["productionId","areaId","taskClass","context","comparisonKey","language","help","speaker","quality","coverage","opportunity","outcome","independent","impact","reason"].every(k=>o[k]===(typeof v[k]==="string"?v[k].trim():v[k])),"Campos locales divergentes.");
   const original=sources.find(s=>s.id===o.sourceId);
   need(original?.kind==="formal-original"&&original.sha256===o.sourceSha256&&original.sessionId===o.sessionId&&sha(original.sha256)&&number(original.durationMs,1,86400000),"No corresponde a un original local.");
   need(number(v.startMs,0,86400000)&&number(v.endMs,1,86400000)&&v.endMs>v.startMs&&number(o.startMs,0,original.durationMs-1)&&number(o.endMs,1,original.durationMs)&&o.endMs>o.startMs&&o.startMs>=v.startMs&&o.endMs-o.startMs===v.endMs-v.startMs,"Intervalo local inválido.");
   const matches=state.sources.filter(s=>s.kind==="formal-original"&&s.sha256===original.sha256&&ref(s.id)&&number(s.durationMs,1,86400000)&&o.endMs<=s.durationMs);
   need(matches.length===1,"No existe un original activo único con esa huella y ese intervalo.");
   const source=matches[0];need(ref(o.areaId)&&active.some(a=>a.id===o.areaId),"Criterio fuera de la rúbrica vigente.");
   need(ref(o.productionId)&&text(o.taskClass,150)&&text(o.context,250)&&text(o.comparisonKey,150)&&text(o.reason,800)&&o.modality==="oral"&&typeof o.independent==="boolean"&&number(o.impact,0,2),"Los campos no cumplen el contrato D02. Corrige el borrador local o registra manualmente; no se recortan.");
   const enums={speaker:["student","teacher","unknown"],help:["none","documented","unknown"],quality:["adequate","insufficient","unknown"],coverage:["complete","partial","unknown"],opportunity:["eligible","not-eligible","unknown"],outcome:["success","difficulty","insufficient"]};
   need(Object.entries(enums).every(([k,list])=>list.includes(o[k])),"Categorías inválidas.");
   const language=o.language==="es"?g.targetLanguage:o.language==="en"&&code(g.supportLanguage)==="en"?g.supportLanguage:["mixed","unknown"].includes(o.language)?"unknown":null;
   need(language,"Idioma sin correspondencia con el objetivo.");
   if(o.outcome!=="insufficient")need(o.speaker==="student"&&language===g.targetLanguage&&o.help!=="unknown"&&o.quality==="adequate"&&o.coverage==="complete"&&o.opportunity==="eligible"&&o.independent,"La propuesta no es una oportunidad puntuable.");
   need(!(state.observations??[]).some(e=>e.payload?.sourceId===source.id&&e.payload?.areaId===o.areaId&&e.payload?.startMs===o.startMs&&e.payload?.endMs===o.endMs),"Intervalo ya registrado; usa revisión de la observación existente.");
   const fields={areaId:o.areaId,productionId:o.productionId,taskClass:o.taskClass,context:o.context,comparisonKey:o.comparisonKey,modality:"oral",language,help:o.help,speaker:o.speaker,attribution:"unresolved",quality:o.quality,coverage:o.coverage,opportunity:o.opportunity,outcome:o.outcome,independent:o.independent,impact:o.impact,reason:o.reason,startMs:o.startMs,endMs:o.endMs};
   proposals.push({id:v.id,sourceId:source.id,sourceSha256:source.sha256,head:state.head,goalId:g.id,rubricId:rb.id,fields,label:(source.title??source.id)+" · "+o.startMs+"–"+o.endMs+" ms · "+o.areaId});
  }catch(e){rejected.push({id:typeof v?.id==="string"&&ref(v.id)?v.id:"invalid",reason:e instanceof Error?e.message:"Propuesta inválida."});}
 }
 return {proposals,rejected};
}
export function localProposalCurrent(proposal,state){
 return Boolean(proposal&&state&&proposal.head===state.head&&proposal.goalId===state.goal?.id&&proposal.rubricId===state.rubric?.id&&state.sources?.some(s=>s.id===proposal.sourceId&&s.kind==="formal-original"&&s.sha256===proposal.sourceSha256&&s.durationMs>=proposal.fields.endMs)&&!(state.observations??[]).some(e=>e.payload?.sourceId===proposal.sourceId&&e.payload?.areaId===proposal.fields.areaId&&e.payload?.startMs===proposal.fields.startMs&&e.payload?.endMs===proposal.fields.endMs));
}
