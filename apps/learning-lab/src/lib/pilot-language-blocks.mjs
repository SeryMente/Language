// Deterministic complete partition of reviewed student segments, with read-only preceding context.
// No splitting of an evidence interval, omission, invented offset, or model-dependent grouping.
export const BLOCK_FORMAT="reviewed-segments-v1";
export function partitionReviewedSegments(segments,limitBytes=16000,limitSegments=100){
 if(!Number.isSafeInteger(limitBytes)||limitBytes<1||!Number.isSafeInteger(limitSegments)||limitSegments<1)throw new Error("Límites de bloques inválidos.");
 const eligible=segments.filter(s=>s.speaker==="student");
 if(new Set(eligible.map(s=>s.id)).size!==eligible.length)throw new Error("Identidad de segmentos ambigua.");
 const groups=[];let group=[],bytes=0;
 for(const s of eligible){
  const n=new TextEncoder().encode(s.text).length;
  if(n>limitBytes)throw new Error("Un segmento excede el límite del bloque; revisa el original sin recortar su texto.");
  if(group.length&&(bytes+n>limitBytes||group.length>=limitSegments)){groups.push(group);group=[];bytes=0;}
  group.push(s);bytes+=n;
 }
 if(group.length)groups.push(group);
 const all=groups.flat().map(s=>s.id);
 if(JSON.stringify(all)!==JSON.stringify(eligible.map(s=>s.id)))throw new Error("Cobertura incompleta de segmentos revisados.");
 return groups.map((g,index)=>({format:BLOCK_FORMAT,index,total:groups.length,segmentIds:g.map(s=>s.id),contextIds:index?groups[index-1].slice(-2).map(s=>s.id):[],startMs:g[0].startMs,endMs:Math.max(...g.map(s=>s.endMs))}));
}

// Position projection only: never establishes speaker identity, acoustic pauses or scores.
// Half-open intervals avoid assigning an exact shared boundary to two adjacent segments.
export function activeTranscriptSegments(segments,positionMs){
 if(!Number.isFinite(positionMs)||positionMs<0||!Array.isArray(segments))return [];
 const ids=segments.filter(s=>s&&typeof s.id==="string"&&Number.isSafeInteger(s.startMs)&&Number.isSafeInteger(s.endMs)&&s.startMs>=0&&s.startMs<s.endMs&&s.startMs<=positionMs&&positionMs<s.endMs).map(s=>s.id);
 return [...new Set(ids)];
}
