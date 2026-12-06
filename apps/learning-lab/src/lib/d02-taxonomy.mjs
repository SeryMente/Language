// Taxonomy is a non-normative selection of the nine-area requirements.
// The teacher still defines and approves each observable criterion and evidence.
export const TAXONOMY={
 fluency:{label:"Fluidez",evidence:"Continuidad, pausas, reformulaciones y recuperación; escucha y contexto."},
 lexicon:{label:"Vocabulario y precisión léxica",evidence:"Elección de palabras y adecuación al significado en contexto."},
 grammar:{label:"Gramática y conjugación",evidence:"Oportunidad gramatical concreta en una producción revisada."},
 pronunciation:{label:"Pronunciación e inteligibilidad",evidence:"Escucha del original y comprensión del oyente; nunca deducir desde texto."},
 coherence:{label:"Coherencia y cohesión",evidence:"Relaciones entre enunciados y continuidad de significado."},
 narrative:{label:"Capacidad narrativa",evidence:"Secuencia, participantes, relaciones temporales y causales en el relato."},
 communicative:{label:"Competencia comunicativa",evidence:"Cumplimiento del propósito con un interlocutor y contexto concretos."}
};
export function coReviewedEvidence(input,result){
 const eligible=new Set(result.trace.observations.filter(o=>o.status==="eligible").map(o=>o.id));
 const rows=input.observations.filter(o=>eligible.has(o.id));
 const pairs=new Map();
 for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
  const a=rows[i],b=rows[j];
  if(a.areaId===b.areaId||a.sourceSha256!==b.sourceSha256||a.sessionId!==b.sessionId||a.order!==b.order||a.phase!==b.phase)continue;
  const startMs=Math.max(a.startMs,b.startMs),endMs=Math.min(a.endMs,b.endMs);
  if(endMs<=startMs)continue;
  const [l,r]=[a,b].sort((x,y)=>x.areaId.localeCompare(y.areaId)),key=JSON.stringify([l.areaId,r.areaId]);
  const p=pairs.get(key)||{areaIds:[l.areaId,r.areaId],overlaps:[]};
  p.overlaps.push({sourceId:l.sourceId,order:l.order,startMs,endMs,leftOutcome:l.outcome,rightOutcome:r.outcome});
  pairs.set(key,p);
 }
 return [...pairs.values()].sort((a,b)=>JSON.stringify(a.areaIds).localeCompare(JSON.stringify(b.areaIds)));
}
