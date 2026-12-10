// Synthetic controller for host-lifecycle fault injection only; no audio/network.
export const PORT="fixture-no-capture";
const records=[];
let hold=null;
export function reset(){records.length=0;hold=null}
export function getRecords(){return records.slice()}
export function holdNext(){let release;const promise=new Promise(r=>release=r);hold={promise,release};return release}
export async function startDocumentOpiSession(opts){
 const r={opts,stops:0,valid:true,assigns:0};
 const context={callId:"synthetic-call",documentId:"synthetic-doc",tabId:4,callStartedAt:"2026-12-09T00:00:00Z"};
 const binding={...context,sessionId:"fixture-session-"+(records.length+1)};
 const snapshot={state:"active",rows:[],gaps:[],microphonePaused:false};
 const ctl={binding,snapshot:()=>snapshot,isViewCurrent:()=>r.valid,assignRole:()=>{r.assigns++;return true},stop(code){if(!r.valid)return;r.valid=false;r.stops++;opts.onTechnicalState({stage:"STOPPED",reasonCode:code});opts.onStop(code)}};
 r.ctl=ctl;records.push(r);opts.onTechnicalState({stage:"AVAILABILITY",reasonCode:null});
 const pending=hold;hold=null;if(pending)await pending.promise;
 opts.onTechnicalState({stage:"ACTIVE",reasonCode:null});opts.onSnapshot(snapshot);
 return ctl
}
