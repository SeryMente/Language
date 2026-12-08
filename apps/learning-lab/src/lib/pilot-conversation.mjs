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


// Browser-safe exact receipt comparison. The server canonicalizes read IDs as
// a sorted set. Do not trust an HTTP 200 or clear drafts on a different record.
export const exchangeStudentIdOK=v=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const recordIdOK=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{5,200}$/.test(v);
export function exchangeReceiptMatches(input,item,expectedStudentId){
 if(!input||!item||typeof item!=="object"||Array.isArray(item)||!exchangeStudentIdOK(expectedStudentId)||item.studentId!==expectedStudentId||!recordIdOK(item.id)||typeof item.createdAt!=="string"||!Number.isFinite(Date.parse(item.createdAt))||item.requestId!==input.requestId||item.kind!==input.kind||item.sampleId!==input.sampleId)return false;
 const same=fields=>fields.every(key=>item[key]===input[key]);
 switch(input.kind){
  case "word":return same(["word","context"]);
  case "vocabulary-entry":return input.author==="owner"&&same(["author","term","note","sourceWordId"]);
  case "feedback":return same(["observation","nextStep","action"]);
  case "history-feedback":return item.reviewed===true&&input.reviewed===true&&same(["observation","nextStep","action"])&&!!item.history&&!!input.history&&["sessionId","sequence","sha256","startMs","endMs","speaker","attribution"].every(key=>item.history[key]===input.history[key]);
  case "message":return same(["sender","text"]);
  case "plan-decision":return same(["planId","baseDecisionId","decision","note"]);
  case "read-receipt":{
   if(!same(["reader"])||!Array.isArray(item.messageIds)||!Array.isArray(input.messageIds)||item.messageIds.length!==input.messageIds.length||new Set(item.messageIds).size!==item.messageIds.length)return false;
   const ids=[...input.messageIds].sort();return item.messageIds.every((id,i)=>id===ids[i]);
  }
  default:return false;
 }
}
