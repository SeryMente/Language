"use client";
type Row={key:string;sourceId:string;sha256:string;kind:string;sessionId:string|null;slot:string|null;relatedSampleId:string|null;occurredDate:string|null;ingestedAt:string;ingestionBasis:string;status:string;label:string};
export type CorpusInventory={scope:string;known:Row[];undated:Row[];missing:{key:string;sourceId:string;reason:string}[];counts:{formalSessions:number;formalOriginals:number;derivatives:number;practiceReceipts:number;writtenCandidates:number;nonCandidates:number;total:number;known:number;undated:number;sourceConflicts:number}};
const statuses:Record<string,string>={original:"Original acreditado para revisión",derivative:"Derivado, no otro original","pending-source":"Recibo pendiente de acreditar","source-conflict":"Fuente no confirmada",pending:"Interacción por revisar",production:"Producción escrita revisada",administrative:"Administrativa",reference:"Referencia ajena",insufficient:"Insuficiente","teacher-reference":"Referencia docente","system-receipt":"Acuse","empty":"Campo vacío"};
const basis:Record<string,string>={"session-manifest":"manifiesto","practice-receipt":"recibo de audio","exchange-receipt":"recibo de interacción"};
function SourceRows({rows}:{rows:Row[]}){return rows.length?<div>{rows.map(r=><article className="pilot-sample" data-corpus-key={r.key} data-corpus-kind={r.kind} key={r.key}>
 <strong>{r.label}</strong><p className="pilot-muted">{statuses[r.status]??r.status} · Ocurrencia: {r.occurredDate??"No acreditada"} · Ingreso ({basis[r.ingestionBasis]??r.ingestionBasis}): {new Date(r.ingestedAt).toLocaleString("es-MX")}</p>
 <details><summary>Identidad y procedencia</summary><p>Registro: <code className="pilot-hash">{r.sourceId}</code></p><p>SHA-256: <code className="pilot-hash">{r.sha256}</code></p>{r.sessionId?<p>Sesión: <code className="pilot-hash">{r.sessionId}</code> · {r.slot}</p>:null}{r.relatedSampleId?<p>Muestra vinculada: <code className="pilot-hash">{r.relatedSampleId}</code> · no acredita una producción oral adicional.</p>:null}</details>
 </article>)}</div>:<p className="pilot-muted">Sin registros en este grupo.</p>;}
export function PilotCorpusInventory({inventory}:{inventory:CorpusInventory}){
 const c=inventory.counts;
 return <details id="corpus-inventory"><summary>Inventario de fuentes · {c.total} registros</summary>
 <p>{c.formalSessions} sesiones formales · {c.formalOriginals} originales formales · {c.derivatives} derivados · {c.practiceReceipts} recibos de práctica y dudas · {c.writtenCandidates} campos textuales candidatos · {c.nonCandidates} registros o campos excluidos.</p>
 <p className="pilot-muted">Orden por fecha de ocurrencia acreditada. A igualdad de fecha, el ingreso solo da un orden de consulta; no prueba la secuencia real. Los originales de una sesión conservan su orden. Los registros sin fecha no se ordenan como si se conociera su ocurrencia.</p>
 {inventory.missing.map(m=><p role="alert" key={m.key}>{m.reason} · <code className="pilot-hash">{m.sourceId}</code></p>)}
 <details><summary>Ocurrencia acreditada ({c.known})</summary><SourceRows rows={inventory.known}/></details>
 <details><summary>Fecha de ocurrencia no acreditada ({c.undated})</summary><SourceRows rows={inventory.undated}/></details>
 <p className="pilot-muted">El inventario conserva fuentes y exclusiones; sus conteos no son número de producciones independientes ni resultados de evaluación.</p>
 </details>;
}
