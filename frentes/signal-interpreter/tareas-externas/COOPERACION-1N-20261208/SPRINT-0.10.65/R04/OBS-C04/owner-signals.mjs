// OBS C04: trusted same-isolated-document integration boundary. No runtime
// permissions, extra timers, DOM reads, storage, network, media, or capture.
// Caller (TRA/OVE integration) authenticates owners and supplies the document
// epoch; do not expose the returned writers on window/globalThis or page events.
// Call snapshot once in existing OBS heartbeat. Counters are cumulative for
// the scope; gaps and saturation remain explicit. Never infer media quality.
const STAGES=["AVAILABILITY","SOURCE_RESOLUTION","GRANT_PREFLIGHT","CAPTURE_START","ACTIVE","RELAY_REQUEST","RELAY_RESPONSE","RELAY_FAILED","STOPPED"];
const HEALTH=["IDLE","STARTING","ACTIVE","ACTIVE_NO_TEXT","PROVIDER_UNCONFIGURED","GRANT_MISSING","SOURCE_UNAVAILABLE","REVOKED","STOPPED","VIEW_FAILURE","FAILED","VIEW_CLEANUP_UNVERIFIED"];
const REASONS=["provider-unconfigured","grant-missing","session-active","identity-lost","source-topology-unresolved","source-unavailable","source-adapter-unavailable","source-route","source-track-changed","source-track-collision","outgoing-track-reference-unavailable","remote-track-reference-unavailable","capture-permission","invalid-window","provider-unavailable","provider-rejected","provider-rate-limit","provider-response","cancelled","timeout","operator-stop","backlog","sequence-gap","lab-active","view-unavailable"];
const AVAIL=["UNKNOWN","AVAILABLE","UNCONFIGURED","NO_GRANT"];
const VIEWS=["EMBEBIDO","PESTANA","CERRADO"];
const SURFACES=["EARNINGS","MIC_REMINDER","QUICK_WIDGET","INCOMING_NOTICE","SCREENSHOT_MASK","TRANSCRIPT_OVERLAY","TRANSCRIPT_TAB","READER_FOCUS","OBS_INDICATOR","POSTCALL_TEARDOWN"];
const MODES=["EMBEDDED","TAB","CLOSED","UNAVAILABLE"];
const GEOMETRY_REASONS=["PLACED","MOVED","RESIZED","SUPPRESSED","CLOSED","RESTORED","VIEWPORT_CHANGED","OWNER_ERROR"];
const n=(x,min,max)=>typeof x==="number"&&Number.isFinite(x)&&x>=min&&x<=max;
const i=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const one=(x,a)=>a.includes(x)?x:"UNKNOWN";
const reason=x=>x===null?null:one(x,REASONS);
const plain=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const keys=()=>Object.fromEntries(STAGES.map(x=>[x,0]));
const empty=()=>({schema:"si-obs-owner-signals/v1",status:"UNAVAILABLE",scope:"SAME_DOCUMENT_TECHNICAL_ONLY",technical:null,view:null,geometry:null,media:"UNKNOWN",componentCost:"UNKNOWN"});
function technical(x){
 if(!plain(x)||!STAGES.includes(x.stage))return null;
 const r=reason(x.reasonCode);
 return {stage:x.stage,reasonCode:r};
}
function view(x){
 if(!plain(x)||x.schema!=="si-tra-health/v1"||!HEALTH.includes(x.stage))return null;
 return {stage:x.stage,reasonCode:reason(x.reasonCode),availability:one(x.availability,AVAIL),view:one(x.view,VIEWS)};
}
function rect(x){
 if(!plain(x)||!n(x.x,-16384,32768)||!n(x.y,-16384,32768)||!n(x.w,1,32768)||!n(x.h,1,32768))return null;
 return {x:x.x,y:x.y,w:x.w,h:x.h};
}
function geometry(x){
 if(!plain(x)||!SURFACES.includes(x.id)||!MODES.includes(x.mode)||typeof x.visible!=="boolean")return null;
 const r=x.rect===null?null:rect(x.rect);
 if(x.visible&&x.mode==="EMBEDDED"&&!r||x.mode==="CLOSED"&&x.visible||x.rect!==null&&!r)return null;
 return {id:x.id,mode:x.mode,visible:x.visible,rect:r,reason:one(x.reason,GEOMETRY_REASONS),placementChangeCount:i(x.renderCount,0,100000)?x.renderCount:null,lastPlacementCostMs:n(x.renderCostMs,0,60000)?x.renderCostMs:null,scope:"CACHED_OWNER_PLACEMENT_NOT_PAINT",controlCoverage:"UNKNOWN",overlap:null};
}
function current(readContext,clock){
 try{const c=readContext(),t=clock();return c&&c.authorized===true&&typeof c.epoch==="object"&&c.epoch!==null&&n(t,0,Number.MAX_SAFE_INTEGER)?{epoch:c.epoch,t}:null;}catch{return null;}
}
export function createOwnerSignals({readContext,clock}={}){
 if(typeof readContext!=="function"||typeof clock!=="function")throw Error("missing-owner-context");
 let scope=null,active=null,lastClock=-1;
 function checked(){
  const c=current(readContext,clock);
  if(!c||c.t<lastClock){scope=null;active=null;lastClock=-1;return null;}
  lastClock=c.t;
  if(scope!==c.epoch){scope=c.epoch;active=null;}
  return c;
 }
 // Each authenticated host attachment gets distinct closures; callbacks from
 // retired host instances cannot mutate the new epoch even in the same call.
 function bind(){
  const c=checked();if(!c)return null;
  const s={epoch:c.epoch,counts:keys(),counterOverflow:false,invalidCount:0,latest:null,lastView:null,seq:0};
  active=s;
  function access(){const k=checked();return k&&active===s&&k.epoch===s.epoch?k:null;}
  function invalid(){s.invalidCount=Math.min(100000,s.invalidCount+1);}
  function onTechnicalState(x){
   const k=access();if(!k)return false;
   let v;try{v=technical(x);}catch{invalid();return false;}
   if(!v){invalid();return false;}
   if(s.counts[v.stage]===100000)s.counterOverflow=true;else s.counts[v.stage]++;
   s.latest={...v,at:k.t};return true;
  }
  function onHealth(x){
   const k=access();if(!k)return false;
   let v;try{v=view(x);}catch{invalid();return false;}
   if(!v){invalid();return false;}
   s.lastView={...v,at:k.t};return true;
  }
  function snapshot({readHealth,readGeometry}={}){
   const k=access();if(!k)return empty();
   // getHealth and getObservation only; no additional layout or capture.
   let liveView=null,g=null;
   try{if(typeof readHealth==="function")liveView=view(readHealth());}catch{}
   try{if(typeof readGeometry==="function")g=geometry(readGeometry());}catch{}
   const end=access();if(!end)return empty();
   if(s.seq>=Number.MAX_SAFE_INTEGER)return empty();
   const t=s.latest,h=s.lastView;
   return {schema:"si-obs-owner-signals/v1",status:"PARTIAL",scope:"SAME_DOCUMENT_TECHNICAL_ONLY",sequence:++s.seq,
    technical:{latest:t?{stage:t.stage,reasonCode:t.reasonCode,ageMs:end.t-t.at}:null,counts:{...s.counts},overflow:s.counterOverflow,invalidCount:s.invalidCount,coverage:"CALLBACKS_OBSERVED_NOT_CONTINUOUS_MEDIA"},
    view:liveView?{...liveView,source:"OWNER_CACHED_READ",ageMs:0}:h?{stage:h.stage,reasonCode:h.reasonCode,availability:h.availability,view:h.view,source:"LAST_CALLBACK_NOT_CURRENT",ageMs:end.t-h.at}:null,
    geometry:g,media:"UNKNOWN",componentCost:"UNKNOWN"};
  }
  function revoke(){if(active===s)active=null;}
  return Object.freeze({onTechnicalState,onHealth,snapshot,revoke});
 }
 return Object.freeze({bind,reset(){active=null;scope=null;lastClock=-1;}});
}
// At relay boundary use this explicit projection, not cleanFields or arbitrary
// object copy. Raw inputs (including unknown reason strings) never exported.
export function projectOwnerSignals(x){
 const out=empty();
 try{
  if(!plain(x)||x.schema!==out.schema||x.scope!==out.scope||x.status!=="PARTIAL"||!i(x.sequence,1,Number.MAX_SAFE_INTEGER))return out;
  out.status="PARTIAL";out.sequence=x.sequence;
  const t=x.technical,counts=keys();
  if(plain(t)&&plain(t.counts)&&STAGES.every(k=>i(t.counts[k],0,100000))&&typeof t.overflow==="boolean"&&i(t.invalidCount,0,100000)){
   for(const k of STAGES)counts[k]=t.counts[k];
   const latest=technical(t.latest);
   out.technical={counts,overflow:t.overflow,invalidCount:t.invalidCount,coverage:"CALLBACKS_OBSERVED_NOT_CONTINUOUS_MEDIA",latest:latest&&n(t.latest.ageMs,0,1e9)?{...latest,ageMs:t.latest.ageMs}:null};
  }
  const v=x.view,h=view(v&&{schema:"si-tra-health/v1",stage:v.stage,reasonCode:v.reasonCode,availability:v.availability,view:v.view});
  if(h&&["OWNER_CACHED_READ","LAST_CALLBACK_NOT_CURRENT"].includes(v.source)&&n(v.ageMs,0,1e9))out.view={...h,source:v.source,ageMs:v.ageMs};
  const g=x.geometry;
  if(g)out.geometry=geometry({id:g.id,mode:g.mode,visible:g.visible,rect:g.rect,reason:g.reason,renderCount:g.placementChangeCount,renderCostMs:g.lastPlacementCostMs});
  return out;
 }catch{return empty()}
}
export const CONTRACT=Object.freeze({schema:"si-obs-owner-signals/v1",stages:[...STAGES]});
