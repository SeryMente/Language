// The documented initial dimensions are suggestions only; not individual evidence or consent.
export const GOAL_PROVENANCE={
 "student-statement":"Formulación del estudiante",
 "teacher-documented":"Documentada por el docente",
 "joint-agreement":"Acuerdo previo documentado",
 "design-proposal":"Propuesta de diseño"
};
export const GOAL_PRIORITY={primary:"Principal",secondary:"Secundaria",unassigned:"Sin prioridad acordada"};
export const GOAL_DIMENSIONS={
 fluency:"Fluidez oral",narrative:"Capacidad narrativa",lexicon:"Vocabulario",past:"Conjugación · pasado",future:"Conjugación · futuro",other:"Otro"
};
export const GOAL_FRAMEWORK=[
 ["fluency","Hablar con mayor fluidez en español.","primary"],
 ["narrative","Contar historias comprensibles con mayor eficacia.","primary"],
 ["lexicon","Ampliar el vocabulario que se utiliza en relatos.","primary"],
 ["past","Utilizar los tiempos del pasado en contexto narrativo.","primary"],
 ["future","Explorar la expresión de acontecimientos futuros.","secondary"]
].map(([dimension,original,priority])=>({original,task:"",behavior:"",context:"",evidence:"",comparison:"",criterion:"",provenance:{dimension,sourceKind:"design-proposal",reference:"Marco inicial del diseño ABDF, pendiente de comprobar su procedencia y acordar con el estudiante.",date:null,priority}}));
export function proposalPhase(proposal,state){
 const published=state.versions.find(v=>v.proposal.id===proposal.id);
 if(published)return published.publication.id===state.current?.publication.id?"vigente":"sustituida";
 if(state.rejections?.some(r=>r.proposalId===proposal.id))return "rechazada";
 if(proposal.baseId!==(state.current?.publication.id??null))return "sustituida";
 if(state.agreements.some(a=>a.proposalId===proposal.id))return "acordada";
 if(state.reviews?.some(r=>r.proposalId===proposal.id))return "en-deliberacion";
 return proposal.workflow==="reviewed-v1"?"en-revision":"propuesta";
}

const goalTextFields=["original","task","behavior","context","evidence","comparison","criterion"];
/** Exact submitted payload vs normalized persisted goal receipt; no inferred approval. */
export function goalReceiptMatches(input,event,actor){
 if(!input||!event||event.actor!==actor||event.kind!==input.kind||event.requestId!==input.requestId?.toLowerCase()||typeof event.id!=="string"||!/^[A-Za-z0-9_-]{5,200}$/.test(event.id)||!Number.isFinite(Date.parse(event.createdAt)))return false;
 const text=(want,got)=>typeof want==="string"&&got===want.trim();
 const ref=(want,got)=>got===(want??null);
 if(input.kind==="proposal"){
  if(!ref(input.baseId,event.baseId)||!ref(input.derivedFrom,event.derivedFrom)||input.workflow!==event.workflow)return false;
  const a=input.content,b=event.content;
  if(!a||!b||!text(a.targetLanguage,b.targetLanguage)||!text(a.supportLanguage,b.supportLanguage)||!Array.isArray(a.objectives)||!Array.isArray(b.objectives)||a.objectives.length!==b.objectives.length)return false;
  return a.objectives.every((x,i)=>{const y=b.objectives[i];if(!x||!y||!goalTextFields.every(k=>text(x[k]??"",y[k])))return false;
   if(x.provenance===undefined)return y.provenance===undefined;
   const p=x.provenance,q=y.provenance;
   return Boolean(p&&q&&p.dimension===q.dimension&&p.sourceKind===q.sourceKind&&p.priority===q.priority&&p.date===q.date&&text(p.reference,q.reference));
  });
 }
 if(event.proposalId!==input.proposalId)return false;
 if(input.kind==="review")return text(input.note,event.note);
 if(input.kind==="rejection")return text(input.reason,event.reason);
 if(input.kind==="agreement")return true;
 if(input.kind==="publication")return ref(input.baseId,event.baseId)&&ref(input.agreementId,event.agreementId)&&text(input.agreementReference??"",event.agreementReference);
 return false;
}
/** One unique event in the persisted history, not an optimistic POST alone. */
export function goalEventForRequest(state,requestId){
 if(!state||!Array.isArray(state.proposals)||!Array.isArray(state.agreements)||!Array.isArray(state.versions))throw Error("Historial de objetivos incoherente.");
 const hits=[...state.proposals,...state.agreements,...(state.reviews??[]),...(state.rejections??[]),...state.versions.map(v=>v.publication)].filter(e=>e?.requestId===requestId);
 if(hits.length>1)throw Error("Comprobante de objetivos duplicado.");
 return hits[0]??null;
}
