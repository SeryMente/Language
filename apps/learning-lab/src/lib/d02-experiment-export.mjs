// D02 private experiment interchange; runs locally and never writes or publishes a rule.
import {evaluate,VERSION} from "./motor-d02.mjs";
import {compareD02Experiment} from "./d02-experiment.mjs";
export const D02_EXPORT_MAX_BYTES=1024*1024;
const SCHEMA="abdf-d02-experiment-v1",enc=new TextEncoder();
const fail=(ok,msg)=>{if(!ok)throw new Error(msg);};
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const hex=x=>typeof x==="string"&&/^[0-9a-f]{64}$/.test(x);
const json=x=>JSON.stringify(x);
async function digest(x){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(json(x)))),b=>b.toString(16).padStart(2,"0")).join("");}
function bounded(x){fail(enc.encode(json(x)).length<=D02_EXPORT_MAX_BYTES,"El ensayo supera el límite de exportación de 1 MiB.");}
function inputBounded(input){
 fail(input&&Array.isArray(input.observations)&&input.observations.length<=100&&Array.isArray(input.sources)&&input.sources.length<=1000&&Array.isArray(input.interventions)&&input.interventions.length<=200&&Array.isArray(input.rubric?.areas)&&input.rubric.areas.length<=12,"Alcance del ensayo no admitido.");
}
async function checkPayload(payload){
 fail(payload?.engine===VERSION&&payload.status==="candidate-teacher-review-required"&&hex(payload.inputSha256)&&hex(payload.resultSha256),"Motor o referencia no compatibles.");
 bounded(payload);inputBounded(payload.input);
 fail(await digest(payload.input)===payload.inputSha256,"La huella de entrada no coincide.");
 fail(await digest(payload.result)===payload.resultSha256,"La huella de referencia no coincide.");
}
export async function exportD02Experiment(payload,parameters){
 // Snapshot before any async operation. No local storage, no network, no audio bytes.
 const p=JSON.parse(json({status:payload?.status,engine:payload?.engine,input:payload?.input,inputSha256:payload?.inputSha256,result:payload?.result,resultSha256:payload?.resultSha256})),rules=JSON.parse(json(parameters));
 await checkPayload(p);
 compareD02Experiment(p,rules);
 const variant=evaluate({...p.input,parameters:rules});
 const body={schema:SCHEMA,engine:VERSION,scope:"private-local-experiment-not-published",payload:p,parameters:rules,variantResult:variant,variantResultSha256:await digest(variant)};
 bounded(body);
 const out={...body,envelopeSha256:await digest(body)};bounded(out);return json(out);
}
export async function verifyD02Experiment(raw){
 fail(typeof raw==="string"&&enc.encode(raw).length<=D02_EXPORT_MAX_BYTES,"Archivo de ensayo fuera del límite.");
 let f;try{f=JSON.parse(raw);}catch{throw new Error("Archivo de ensayo inválido.");}
 fail(f&&Object.keys(f).sort().join(",")==="engine,envelopeSha256,parameters,payload,schema,scope,variantResult,variantResultSha256"&&f.schema===SCHEMA&&f.engine===VERSION&&f.scope==="private-local-experiment-not-published"&&hex(f.envelopeSha256)&&hex(f.variantResultSha256),"Formato o versión de ensayo no compatible.");
 const {envelopeSha256,...body}=f;
 fail(await digest(body)===envelopeSha256,"La huella del archivo no coincide.");
 await checkPayload(f.payload);
 const compared=compareD02Experiment(f.payload,f.parameters);
 const replay=evaluate({...f.payload.input,parameters:f.parameters});
 fail(await digest(f.variantResult)===f.variantResultSha256&&await digest(replay)===f.variantResultSha256&&equal(replay,f.variantResult),"La variante no se reproduce exactamente.");
 // Never return imported observations or apply the imported rules to the current ledger.
 return{status:"verified-local-experiment-not-published",engine:VERSION,referenceResultSha256:f.payload.resultSha256,variantResultSha256:f.variantResultSha256,envelopeSha256,parameters:compared.parameters,groups:compared.rows.length,changedGroups:compared.rows.filter(r=>r.changed).length};
}
