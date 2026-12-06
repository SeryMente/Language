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
