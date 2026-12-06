// Immutable message receipts and explicit learner decisions; no inferred agreement or read status.
export function currentPlanDecision(items,planId){
 const decisions=items.filter(x=>x.kind==="plan-decision"&&x.planId===planId);
 let previous=null,remaining=new Map(decisions.map(x=>[x.id,x]));
 if(remaining.size!==decisions.length)throw new Error("Decisiones duplicadas.");
 while(remaining.size){
  const next=[...remaining.values()].filter(x=>x.baseDecisionId===(previous?.id??null));
  if(next.length!==1)throw new Error("La cadena de decisiones requiere reconciliación; no se presume un acuerdo.");
  previous=next[0];remaining.delete(previous.id);
 }
 return previous;
}
export function conversationState(items,role){
 const messages=items.filter(x=>x.kind==="message").slice().sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));
 const lookup=new Map(messages.map(m=>[m.id,m])),mine=new Set(),peer=new Set();
 for(const r of items.filter(x=>x.kind==="read-receipt")){
  for(const id of r.messageIds){
   const message=lookup.get(id);
   if(!message||message.sender===r.reader)throw new Error("Acuse de lectura ajeno a la conversación.");
   (r.reader===role?mine:peer).add(id);
  }
 }
 return{messages:messages.map(m=>({...m,read:m.sender===role?peer.has(m.id):mine.has(m.id)})),unread:messages.filter(m=>m.sender!==role&&!mine.has(m.id)).map(m=>m.id)};
}
