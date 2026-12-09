// OBS C06: private adapter for TRA R69 bindObservation() lifecycle.
// Reuse C04 typed projection. No DOM, extra timers, messages, media or storage.
// Caller proves the current authorized call-document scope and keeps this object
// private. Never expose it to MAIN world or an untrusted message listener.
import {createOwnerSignals,projectOwnerSignals} from "./owner-signals.mjs";
const SCHEMA="si-obs-attempt-evidence/v1",TTL=120000,MAX=Number.MAX_SAFE_INTEGER;
const n=(x,a,b)=>typeof x==="number"&&Number.isFinite(x)&&x>=a&&x<=b;
const i=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const empty=()=>({schema:SCHEMA,status:"UNAVAILABLE",scope:"AUTHORIZED_CALL_DOCUMENT",sequence:null,attemptsStarted:null,attemptsRetired:null,active:null,lastRetired:null,cleanup:null,media:"UNKNOWN",componentCost:"UNKNOWN"});
const cleanupValue=x=>x&&i(x.pending,0,2)&&((x.stage==="VIEW_ERASURE_CLEAR"&&x.pending===0)||(x.stage==="VIEW_ERASURE_UNVERIFIED"&&x.pending>0))?{stage:x.stage,pending:x.pending}:null;
export function createObservationBridge({readContext,clock}={}){
 if(typeof readContext!=="function"||typeof clock!=="function")throw Error("missing-observation-context");
 let doc=null,last=-1,active=null,retired=null,cleanup=null,started=0,finished=0,seq=0;
 function clear(){
  if(active)try{active.sink.revoke()}catch{}
  doc=null;active=null;retired=null;cleanup=null;started=finished=seq=0;last=-1;
 }
 function context(){
  try{
   const c=readContext(),t=clock();
   if(!c||c.authorized!==true||!c.epoch||typeof c.epoch!=="object"||!n(t,0,MAX)||t<last){clear();return null}
   if(doc!==c.epoch){clear();doc=c.epoch}
   last=t;return {doc,t};
  }catch{clear();return null}
 }
 function current(a){
  const c=context();return c&&active===a&&a.doc===c.doc?c:null;
 }
 function bindObservation(){
  const c=context();if(!c||active||started>=MAX)return null;
  const a={doc:c.doc,ordinal:started+1,epoch:Object.freeze({}),sink:null};
  active=a;
  try{
   const owner=createOwnerSignals({readContext:()=>({authorized:active===a&&doc===a.doc,epoch:a.epoch}),clock});
   a.sink=owner.bind();
   if(!a.sink||!current(a))throw Error("binding-unavailable");
   started=a.ordinal;
  }catch{active=null;return null}
  return Object.freeze({
   onTechnicalState:x=>{try{return !!current(a)&&a.sink.onTechnicalState(x)===true}catch{return false}},
   onHealth:x=>{try{return !!current(a)&&a.sink.onHealth(x)===true}catch{return false}},
   revoke(){
    const k=current(a);if(!k)return;
    // Retain only fixed, already projected terminal evidence. No reader/layout
    // calls during revoke. It is historical, never an active media observation.
    let s=null;
    try{s=projectOwnerSignals(a.sink.snapshot())}catch{}
    const end=current(a);if(!end)return;
    try{a.sink.revoke()}finally{active=null}
    if(finished<MAX)finished++;
    if(s?.status==="PARTIAL"){
     s.geometry=null;
     if(s.view)s.view.source="LAST_CALLBACK_NOT_CURRENT";
     retired={ordinal:a.ordinal,at:end.t,signals:s};
    }else retired=null;
   }
  });
 }
 function onCleanup(x){
  const c=context();if(!c)return false;
  try{
   const v=cleanupValue(x),end=context();if(!v||!end||end.doc!==c.doc)return false;
   // TRA cleanup is the host aggregate, possibly from a retired call;
   // it is not erasure proof or quality evidence for this call.
   cleanup={...v,at:end.t,source:"OWNER_CALLBACK_HOST_AGGREGATE"};return true;
  }catch{return false}
 }
 function snapshot({readHealth,readGeometry,readCleanup}={}){
  const c=context();if(!c||seq>=MAX)return empty();
  const a=active;let live=null;
  try{
   if(a)live=projectOwnerSignals(a.sink.snapshot({readHealth,readGeometry}));
   if(typeof readCleanup==="function"){
    const v=cleanupValue(readCleanup()),k=context();
    if(k&&k.doc===c.doc)cleanup=v?{...v,at:k.t,source:"OWNER_CACHED_HOST_AGGREGATE"}:null;
   }
  }catch{}
  const end=context();if(!end||end.doc!==c.doc)return empty();
  if(active!==a)live=null; // no cross-attempt mixing on reentrant getter
  if(retired&&end.t-retired.at>=TTL)retired=null;
  if(cleanup&&end.t-cleanup.at>=TTL)cleanup=null;
  const out={schema:SCHEMA,status:"PARTIAL",scope:"AUTHORIZED_CALL_DOCUMENT",sequence:++seq,attemptsStarted:started,attemptsRetired:finished,
   active:live?.status==="PARTIAL"&&a?{ordinal:a.ordinal,signals:live}:null,
   lastRetired:retired?{ordinal:retired.ordinal,ageMs:end.t-retired.at,signals:retired.signals}:null,
   cleanup:cleanup?{stage:cleanup.stage,pending:cleanup.pending,ageMs:end.t-cleanup.at,source:cleanup.source}:null,
   media:"UNKNOWN",componentCost:"UNKNOWN"};
  return projectAttemptEvidence(out);
 }
 return Object.freeze({bindObservation,onCleanup,snapshot,reset:clear});
}
// Use the same fixed projection at persistence/export boundary. Do not trust
// a supplied source/schema as authority; transport authorization remains external.
export function projectAttemptEvidence(x){
 const out=empty();
 try{
  if(!x||x.schema!==SCHEMA||x.scope!==out.scope||x.status!=="PARTIAL"||!i(x.sequence,1,MAX)||!i(x.attemptsStarted,0,MAX)||!i(x.attemptsRetired,0,x.attemptsStarted)||x.attemptsStarted-x.attemptsRetired>1)return out;
  out.status="PARTIAL";out.sequence=x.sequence;out.attemptsStarted=x.attemptsStarted;out.attemptsRetired=x.attemptsRetired;
  if(x.active&&x.attemptsStarted===x.attemptsRetired+1&&x.active.ordinal===x.attemptsStarted){
   const s=projectOwnerSignals(x.active.signals);if(s.status==="PARTIAL")out.active={ordinal:x.active.ordinal,signals:s};
  }
  if(x.lastRetired&&x.lastRetired.ordinal===x.attemptsRetired&&x.attemptsRetired>0&&n(x.lastRetired.ageMs,0,TTL-0.001)&&(!out.active||x.lastRetired.ordinal<out.active.ordinal)){
   const s=projectOwnerSignals(x.lastRetired.signals);
   if(s.status==="PARTIAL"){
    s.geometry=null;
    if(s.view)s.view.source="LAST_CALLBACK_NOT_CURRENT";
    out.lastRetired={ordinal:x.lastRetired.ordinal,ageMs:x.lastRetired.ageMs,signals:s};
   }
  }
  const v=cleanupValue(x.cleanup);if(v&&n(x.cleanup.ageMs,0,TTL-0.001)&&["OWNER_CALLBACK_HOST_AGGREGATE","OWNER_CACHED_HOST_AGGREGATE"].includes(x.cleanup.source))out.cleanup={...v,ageMs:x.cleanup.ageMs,source:x.cleanup.source,scope:"HOST_AGGREGATE_NOT_CALL_ATTRIBUTION_OR_ERASURE_PROOF"};
  return out;
 }catch{return empty()}
}
