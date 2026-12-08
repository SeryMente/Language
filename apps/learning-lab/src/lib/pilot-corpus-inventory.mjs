// LAN-44: a read-only index over the existing verified private ledgers.
// The same original, its derivative, and a linked message are NOT three
// independent productions. Dates of occurrence and durable intake are separate.
const validDate=v=>v===null||typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const validTime=v=>typeof v==="string"&&Number.isFinite(Date.parse(v));
const hash=v=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
const id=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{5,200}$/.test(v);
const fail=(ok,message)=>{if(!ok)throw Error(message);};
export function projectCorpusInventory(history,practice,state){
 const rows=[],keys=new Set(),mediaIds=new Set(),sourceIds=new Set(),sessions=new Set();
 const add=(r)=>{
  fail(id(r.sourceId)&&hash(r.sha256)&&validDate(r.occurredDate)&&validTime(r.ingestedAt)&&!keys.has(r.key),"Identidad, fecha o duplicación en el corpus.");
  keys.add(r.key);rows.push(r);
 };
 const audio=(a,r)=>{
  fail(!mediaIds.has(a.id),"Original o derivado duplicado en el corpus.");mediaIds.add(a.id);
  add({key:"audio:"+a.id,sourceId:a.id,sha256:a.sha256,modality:"audio",...r});
 };
 const sources=state.sources;
 fail(Array.isArray(sources)&&new Set(sources.map(s=>s.id)).size===sources.length,"Originales analíticos ambiguos.");
 for(const session of history){
  fail(id(session.id)&&!sessions.has(session.id)&&Number.isSafeInteger(session.sequence)&&session.sequence>0,"Sesión formal ambigua.");
  sessions.add(session.id);
  for(const a of session.assets){
   const derivative=a.slot==="playback",source=sources.find(s=>s.id===a.id);
   fail(derivative?!source:source&&source.kind==="formal-original"&&source.sessionId===session.id&&source.sha256===a.sha256&&source.recordedDate===session.recordedAt&&source.slot===a.slot,"Manifestación de sesión no coincide con el corpus.");
   if(source)sourceIds.add(source.id);
   audio(a,{kind:derivative?"formal-derivative":"formal-original",sessionId:session.id,sequence:session.sequence,slot:a.slot,task:null,planAgreementId:null,relatedSampleId:null,occurredDate:session.recordedAt,ingestedAt:session.createdAt,ingestionBasis:"session-manifest",status:derivative?"derivative":"original",label:"Sesión "+session.sequence+" · "+a.name});
  }
 }
 for(const a of practice){
  const source=sources.find(s=>s.id===a.id),issue=state.practiceIssues?.some(i=>i.id===a.id);
  fail(!source||source.kind==="practice-original"&&source.sha256===a.sha256&&source.task===a.task&&source.planAgreementId===a.planAgreementId,"Fuente autónoma no coincide con el recibo.");
  if(source)sourceIds.add(source.id);
  const kind=a.task==="language-question-v1"?"audio-question":a.task?.startsWith("plan-")?"agreed-practice":"autonomous-practice";
  const label=kind==="audio-question"?"Duda oral":kind==="agreed-practice"?"Práctica acordada":"Práctica autónoma";
  audio(a,{kind,sessionId:source?.sessionId??null,sequence:null,slot:"practice",task:a.task,planAgreementId:a.planAgreementId??null,relatedSampleId:null,occurredDate:source?.recordedDate??null,ingestedAt:a.createdAt,ingestionBasis:"practice-receipt",status:issue?"source-conflict":source?"original":"pending-source",label});
 }
 fail(sourceIds.size===sources.length,"Original analítico sin fuente de custodia.");
 const interactions=state.interactionCorpus;
 for(const c of interactions.rows){
  fail(!mediaIds.has(c.sourceId),"Colisión entre audio e interacción.");
  add({key:"text:"+JSON.stringify([c.sourceId,c.field]),sourceId:c.sourceId,sha256:c.sourceSha256,modality:"written",kind:"interaction-"+c.sourceKind,sessionId:null,sequence:null,slot:c.field,task:null,planAgreementId:null,relatedSampleId:c.sampleId,occurredDate:c.review?.available?c.review.payload.occurredDate:null,ingestedAt:c.ingestedAt,ingestionBasis:"exchange-receipt",status:c.status,label:c.field==="text"?"Mensaje del alumno":c.field==="word"?"Palabra o expresión":c.field==="context"?"Contexto de vocabulario":"Comentario del alumno"});
 }
 for(const x of interactions.excluded){
  fail(!mediaIds.has(x.sourceId),"Colisión entre audio y registro excluido.");
  add({key:"excluded:"+JSON.stringify([x.sourceId,x.field]),sourceId:x.sourceId,sha256:x.sourceSha256,modality:"non-production",kind:x.sourceKind,sessionId:null,sequence:null,slot:x.field,task:null,planAgreementId:null,relatedSampleId:null,occurredDate:null,ingestedAt:x.ingestedAt,ingestionBasis:"exchange-receipt",status:x.reason,label:x.reason==="teacher-reference"?"Referencia del docente":x.reason==="system-receipt"?"Acuse del sistema":"Campo vacío"});
 }
 const partOrder={"original-1":1,"original-2":2,"playback":3};
 const group=r=>r.sequence!==null?"session:"+r.sessionId:r.key;
 const tie=(a,b)=>Date.parse(a.ingestedAt)-Date.parse(b.ingestedAt)||group(a).localeCompare(group(b))||(partOrder[a.slot]??0)-(partOrder[b.slot]??0)||a.key.localeCompare(b.key);
 const known=rows.filter(x=>x.occurredDate!==null).sort((a,b)=>a.occurredDate.localeCompare(b.occurredDate)||tie(a,b));
 const undated=rows.filter(x=>x.occurredDate===null).sort(tie);
 const missing=[...interactions.missing.map(x=>({key:"interaction:"+x.reviewId,sourceId:x.sourceId,reason:x.reason})),...(state.practiceIssues??[]).filter(x=>!mediaIds.has(x.id)).map(x=>({key:"practice:"+x.id,sourceId:x.id,reason:x.reason}))];
 return{scope:"private-source-inventory-not-scored",known,undated,missing,counts:{formalSessions:sessions.size,formalOriginals:rows.filter(x=>x.kind==="formal-original").length,derivatives:rows.filter(x=>x.kind==="formal-derivative").length,practiceReceipts:practice.length,writtenCandidates:interactions.rows.length,nonCandidates:interactions.excluded.length,total:rows.length,known:known.length,undated:undated.length,sourceConflicts:rows.filter(x=>x.status==="source-conflict").length}};
}
