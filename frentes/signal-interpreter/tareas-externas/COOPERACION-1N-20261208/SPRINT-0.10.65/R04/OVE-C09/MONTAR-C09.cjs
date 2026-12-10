(function wire(){
const fs=require("fs"),path=require("path"),crypto=require("crypto"),{spawnSync}=require("child_process");
const root=process.argv[2],w=path.join(root,"ENSAMBLAJE-NO-INSTALAR"),sha=p=>crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex"),read=p=>JSON.parse(fs.readFileSync(p)),check=(v,m)=>{if(!v)throw Error(m)};
const comp=path.join(root,"RECIBO-C09-COMPOSICION.json");check(sha(comp)==="ba84b90a51b3cc824761938688accfa4577ec905c8c6fde4b610e3e35bc2f81d","Composition");const pre=read(comp).files;
for(const [n,h] of Object.entries(pre))check(sha(path.join(w,n))===h,"Preimage "+n);
const originals=path.join(root,"PREIMAGENES-MONTAJE");fs.mkdirSync(originals);
const touched=[];
function edit(n,fn){const p=path.join(w,n);check(pre[n]&&sha(p)===pre[n],"Pin "+n);const b=path.join(originals,n);fs.mkdirSync(path.dirname(b),{recursive:true});fs.copyFileSync(p,b,fs.constants.COPYFILE_EXCL);let s=fs.readFileSync(p,"utf8");const r=(a,b)=>{check(s.split(a).length===2,"Anchor "+n+" "+a.slice(0,80));s=s.replace(a,b)};fn(r,()=>s);fs.writeFileSync(p,s);touched.push(n)}
function add(n,src){const p=path.join(w,n);check(!fs.existsSync(p),"Exists "+n);fs.mkdirSync(path.dirname(p),{recursive:true});fs.copyFileSync(path.join(root,src),p,fs.constants.COPYFILE_EXCL);touched.push(n)}
const ove="extension/ove-ui/";
edit(ove+"shell.mjs",r=>{
 r('return Object.freeze({hide,restore,destroy,revalidate:placeNow,','return Object.freeze({ownsNode:n=>!!n&&(n===host||host.contains(n)),hide,restore,destroy,revalidate:placeNow,');
 r('return Object.freeze({update,revalidate,destroy,visible:()=>visible});','return Object.freeze({ownsNode:n=>!!n&&(n===host||host.contains(n)),update,revalidate,destroy,visible:()=>visible});');
});
edit(ove+"local-presentation.mjs",r=>{
 r('revalidate:shell.revalidate,getGeometry:shell.getGeometry,','dispose:()=>{const ok=purge();try{wire?.disconnect()}catch{}return ok},ownsNode:shell.ownsNode,revalidate:shell.revalidate,getGeometry:shell.getGeometry,');
 r('if(!producer||typeof authorized!=="function"){mount(unknown);return Object.freeze({update:()=>indicator.update(null),destroy:()=>indicator.destroy()})}','if(!producer||typeof authorized!=="function"){mount(unknown);return Object.freeze({ownsNode:n=>indicator.ownsNode(n),update:()=>indicator.update(null),destroy:()=>indicator.destroy()})}');
 r('try{return bindObservationIndicator({producer,readProducer,authorized,clock,mount})}','try{const b=bindObservationIndicator({producer,readProducer,authorized,clock,mount});return Object.freeze({...b,ownsNode:n=>indicator.ownsNode(n)})}');
 r('catch{indicator?.destroy();mount(unknown);return Object.freeze({update:()=>indicator.update(null),destroy:()=>indicator.destroy()})}','catch{indicator?.destroy();mount(unknown);return Object.freeze({ownsNode:n=>indicator.ownsNode(n),update:()=>indicator.update(null),destroy:()=>indicator.destroy()})}');
});
edit(ove+"source-view-bridge.mjs",r=>{
 r('binding=Object.freeze({...binding});port=runtime.connect({name:SOURCE_PORT});\n   port.onMessage.addListener(receive);port.onDisconnect.addListener(disconnect);','binding=Object.freeze({...binding});port=runtime.connect({name:SOURCE_PORT});const connected=port;\n   connected.onMessage.addListener(m=>{if(port===connected)receive(m)});connected.onDisconnect.addListener(()=>{if(port===connected)disconnect()});');
 r('function dispose(){if(disposed)return;disposed=true;const p=port,c=cleanupPort;cleanupPort=null;disconnect();try{p?.disconnect()}catch{}try{c?.disconnect()}catch{}}',`function retireInactiveBinding(){
  if(busy||disposed)return false;
  if(!binding&&!local&&!remote&&!port)return true;
  if(host?.getBinding?.())return false;
  if(local){if(local.view?.dispose?.()!==true)return false;local=null}
  const q=host?.getCleanup?.();
  if(remote&&!remote.removed||cleanupPort||q?.stage!=="VIEW_ERASURE_CLEAR"||q.pending!==0)return false;
  const p=port;port=null;registered=false;binding=null;remote=null;savedGeometry=null;finishPending();try{p?.disconnect()}catch{}return true
 }
 function dispose(){if(disposed)return;disposed=true;try{local?.view?.dispose?.()}catch{}local=null;const p=port,c=cleanupPort;cleanupPort=null;disconnect();try{p?.disconnect()}catch{}try{c?.disconnect()}catch{}}`);
 r('restoreEmbedded,applyMenuCommand,dispose,reconcileCleanup:','restoreEmbedded,applyMenuCommand,retireInactiveBinding,revalidatePlacement:()=>local?.view?.revalidate?.()??false,readVisibleRect:()=>local?.view?.getVisibleRect?.()??null,ownsNode:n=>local?.view?.ownsNode?.(n)===true,dispose,reconcileCleanup:');
});
edit(ove+"transcript-entry.mjs",r=>r('// Fail-closed entry until the TRA owner supplies the authenticated view bootstrap.\n// Do not use globals, URL parameters or untrusted page messages as authority.\ndocument.getElementById("status").textContent="Vista pendiente de vinculación autorizada";\ndocument.getElementById("minimize").disabled=true;','// Entry remains fail-closed unless the exact worker-owned view port authenticates.\nimport {bootstrapOwnedTab} from "./tab-bootstrap.mjs";\nbootstrapOwnedTab();'));
add(ove+"document-presentation.mjs","DOCUMENT-PRESENTATION.mjs");
add("extension/ui/ove-dashboard-entry.mjs","OVE-DASHBOARD-ENTRY.mjs");
edit("extension/ui/popup.html",r=>{
 r('<small id="transcriptionStatus">Desactivada temporalmente</small>','<small id="transcriptionStatus">Estado de sesión en Overlays</small>');
 r('<p class="transcription-disabled-note">La función de transcripción está desactivada en esta versión. No se captura ni se transmite audio para transcribir.</p>','<p class="transcription-disabled-note">Consulta el estado acreditado de la sesión y sus vistas en Overlays. La presentación no concede autorización de captura.</p>');
 r('<script src="drive-developer-ui.js"></script>','<script src="drive-developer-ui.js"></script>\n    <script type="module" src="ove-dashboard-entry.mjs"></script>');
});
edit("extension/ui/popup.js",r=>r('if ($("transcriptionStatus")) $("transcriptionStatus").textContent = "Desactivada temporalmente";','if ($("transcriptionStatus")) $("transcriptionStatus").textContent = "Estado de sesión en Overlays";'));
edit("extension/ui/dashboard-navigation.js",r=>{
 r('description: "La función está desactivada temporalmente. No se captura ni se transmite audio para transcripción."','description: "Consulta la sesión acreditada y sus vistas en Overlays; no habilita captura."');
 r('detail: "Servicio desactivado temporalmente"','detail: "Estado de sesión y disponibilidad"');
});
edit("extension/content.js",r=>{
 r('var callPlacementFrame = null, callPlacementObserver = null, callPlacementTimer = null;',`var oveDocumentPresentation=null,oveDocumentLoad=null,oveDocumentRetired=false;
  function oveCandidate(){
    var id=currentCallId();
    return {activeCall:runtimeMarker.active===true&&window.top===window&&location.origin===AUTHORIZED_PROFILE_ORIGIN&&!!id&&!isRatingRoute()&&!labSafetyLock&&state.callId===id&&!state.pendingCallEnd&&typeof state.callStartedAt==="string",callId:id,callStartedAt:state.callStartedAt,
      featureEnabled:config.transcriptionAvailable===true&&config.transcriptionEnabled===true,observationEnabled:config.observationEnabled===true&&config.performanceTelemetryEnabled===true,overlaysEnabled:config.overlaysGlobalEnabled!==false,
      fullscreen:!!document.fullscreenElement,hidden:document.visibilityState!=="visible",privacy:screenshotOverlayInProgress===true};
  }
  function reconcileOveDocument(){
    if(oveDocumentRetired)return;
    if(oveDocumentPresentation){
      var ready=oveDocumentPresentation.reconcile();
      if(ready)oveDocumentPresentation.attachControls(overlayRoot);
      if(oveDocumentPresentation.needsPlacement()&&!callPlacementObserver)startCallOverlayPlacement();
      return;
    }
    var c=oveCandidate();
    if(!c.activeCall||!document.documentElement||(!c.featureEnabled&&!c.observationEnabled)||oveDocumentLoad)return;
    var tra=globalThis.SignalOpiCallDocument;if(!tra?.readContext||!tra?.getR04Host)return;
    oveDocumentLoad=import(chrome.runtime.getURL("extension/ove-ui/document-presentation.mjs")).then(function(m){
      if(oveDocumentRetired||!runtimeMarker.active)return;
      oveDocumentPresentation=m.createDocumentPresentation({doc:document,runtime:chrome.runtime,readCandidate:oveCandidate,attest:tra.readContext,getHost:tra.getR04Host,
        readProducer:function(){return globalThis.SignalObservationHealth},requestLayout:function(){startCallOverlayPlacement()},releaseLayout:function(){stopCallOverlayPlacementIfUnused()}});
      reconcileOveDocument();
    }).catch(function(){});
  }
  function retireOveDocument(){
    oveDocumentRetired=true;try{oveDocumentPresentation?.dispose()}catch(_){}oveDocumentPresentation=null;
  }
  window.addEventListener("pagehide",retireOveDocument,{once:true});
  var callPlacementFrame = null, callPlacementObserver = null, callPlacementTimer = null;`);
 r('overlayHost && overlayHost.contains(node) || microphoneReminderHost && microphoneReminderHost.contains(node)));','overlayHost && overlayHost.contains(node) || microphoneReminderHost && microphoneReminderHost.contains(node) || oveDocumentPresentation?.ownsNode(node)===true));');
 r('setCallOverlayPlacement(overlayHost,null,"suppressed");setCallOverlayPlacement(microphoneReminderHost,null,"suppressed");callPlacementKey=null;return;','setCallOverlayPlacement(overlayHost,null,"suppressed");setCallOverlayPlacement(microphoneReminderHost,null,"suppressed");oveDocumentPresentation?.invalidateLayout();callPlacementKey=null;return;');
 r('if(obstacles===null){setCallOverlayPlacement(overlayHost,null,"suppressed");setCallOverlayPlacement(microphoneReminderHost,null,"suppressed");}','if(obstacles===null){setCallOverlayPlacement(overlayHost,null,"suppressed");setCallOverlayPlacement(microphoneReminderHost,null,"suppressed");oveDocumentPresentation?.invalidateLayout();}');
 r('if(screenshotOverlayInProgress)setCallOverlayPlacement(overlayHost,null,"privacy");\n      else placeCallSurface(overlayHost,overlayRoot,v,protectedRects,"left",true);','var earningsRect=null;\n      if(screenshotOverlayInProgress)setCallOverlayPlacement(overlayHost,null,"privacy");\n      else earningsRect=placeCallSurface(overlayHost,overlayRoot,v,protectedRects,"left",true);\n      if(screenshotOverlayInProgress)oveDocumentPresentation?.invalidateLayout();\n      else oveDocumentPresentation?.publishLayout({viewport:v,nativeRects:obstacles,micRect:r,earningsRect:earningsRect});');
 r('if(callPlacementFrame!==null||(!overlayHost&&!microphoneReminderHost))return;','if(callPlacementFrame!==null||(!overlayHost&&!microphoneReminderHost&&!oveDocumentPresentation?.needsPlacement()))return;');
 r('try{layoutCallOverlays();}catch(_){setCallOverlayPlacement(overlayHost,null,"suppressed");setCallOverlayPlacement(microphoneReminderHost,null,"suppressed");callPlacementKey=null;}','try{layoutCallOverlays();}catch(_){setCallOverlayPlacement(overlayHost,null,"suppressed");setCallOverlayPlacement(microphoneReminderHost,null,"suppressed");oveDocumentPresentation?.invalidateLayout();callPlacementKey=null;}');
 r('if(overlayHost||microphoneReminderHost){callPlacementKey=null;requestCallOverlayPlacement();return;}','if(overlayHost||microphoneReminderHost||oveDocumentPresentation?.needsPlacement()){callPlacementKey=null;requestCallOverlayPlacement();return;}');
 r('function syncCallMicrophoneReminder() {\n    if (!runtimeMarker.active) return;','function syncCallMicrophoneReminder() {\n    if (!runtimeMarker.active) return;\n    try{reconcileOveDocument()}catch(_){}');
 r('var stopReason = reason || "hotload-replace";','var stopReason = reason || "hotload-replace";\n    retireOveDocument();');
 r('screenshotOverlayInProgress=true;','screenshotOverlayInProgress=true;oveDocumentPresentation?.invalidateLayout();');
});
const mf="manifest.json",m=read(path.join(w,mf)),war=m.web_accessible_resources.find(x=>x.matches.length===1&&x.matches[0]==="https://app.cloudinterpreter.com/*");check(war&&Array.isArray(war.resources),"WAR");
const existing=JSON.stringify(m.permissions)+JSON.stringify(m.host_permissions);
const closure=new Set();function visit(n){if(closure.has(n))return;closure.add(n);const s=fs.readFileSync(path.join(w,n),"utf8");for(const x of s.matchAll(/^import\s+(?:[^;\n]+?\s+from\s+)?["'](\.[^"']+)["']/gm)){const p=path.posix.normalize(path.posix.join(path.posix.dirname(n),x[1]));check(!p.startsWith("../")&&fs.existsSync(path.join(w,p)),"Import "+p);visit(p)}}
visit(ove+"document-presentation.mjs");for(const n of ["extension/tra-opi/session-view-owner.mjs","extension/tra-opi/view-wire.mjs","extension/tra-opi/semantic-renderer.mjs"])visit(n);
check(![...closure].some(n=>n.startsWith("extension/ui/")||n.endsWith(".html")||!n.endsWith(".mjs")),"WAR closure");
const extra=[...closure].filter(n=>!war.resources.includes(n)).sort();war.resources.push(...extra);
check(existing===JSON.stringify(m.permissions)+JSON.stringify(m.host_permissions)&&m.version==="0.10.64","Permissions/version changed");
const mf0=fs.readFileSync(path.join(w,mf),"utf8");
// Preserve existing manifest formatting outside the single resource list.
const anchor='"extension/tra-opi/pcm-worklet.js"';check(mf0.split(anchor).length===2,"Manifest anchor");
edit(mf,r=>r(anchor,anchor+extra.map(n=>",\n        "+JSON.stringify(n)).join("")));
check(JSON.stringify(read(path.join(w,mf)))===JSON.stringify(m),"Manifest delta only WAR");
const git=(...args)=>spawnSync("git",["-C",w,"-c","core.autocrlf=false","-c","core.safecrlf=false",...args],{encoding:null,windowsHide:true,timeout:30000,maxBuffer:16*1024*1024}),ok=(q,n)=>{check(q.status===0&&!q.error,n+" "+String(q.stderr||q.error||"").slice(0,1300));return q.stdout};
for(const [n,h] of Object.entries(pre))if(!touched.includes(n))check(sha(path.join(w,n))===h,"Other file "+n);
for(const n of touched.filter(n=>/\.(js|mjs)$/.test(n))){const z=spawnSync(process.execPath,["--check",path.join(w,n)],{encoding:"utf8",windowsHide:true});check(z.status===0,"Syntax "+n+" "+z.stderr)}
ok(git("add","-N","--",...touched.filter(n=>!pre[n])),"Intent");
const patch=path.join(root,"OVE-SI65-R04-C09-MONTAJE-DOCUMENTO-SUPLEMENTO.patch");fs.writeFileSync(patch,ok(git("diff","--binary","--no-ext-diff","--",...touched),"Patch"),{flag:"wx"});
const changes=Object.fromEntries(touched.map(n=>[n,{before:pre[n]??null,after:sha(path.join(w,n))}]));
ok(git("apply","--reverse","--check",patch),"Reverse check");ok(git("apply","--reverse",patch),"Reverse");
for(const n of touched)if(pre[n])check(sha(path.join(w,n))===pre[n],"Reverse "+n);
ok(git("apply","--check",patch),"Apply check");ok(git("apply",patch),"Apply");
for(const [n,x] of Object.entries(changes))check(sha(path.join(w,n))===x.after,"Forward "+n);
const out={status:"DOCUMENT_MOUNT_PREPARED_NO_INSTALL",composition:sha(comp),paths:Object.keys(changes).length,changed:changes,warAdded:extra,patch:sha(patch),qualification:"Isolated assembly only. Source authority is existing TRA readContext; no flag activation, provider, capture, new permissions, version bump or release package."};
const f=path.join(root,"RESULTADO-C09-MONTAJE.json");fs.writeFileSync(f,JSON.stringify(out,null,2)+"\n",{flag:"wx"});
console.log(JSON.stringify({status:out.status,receipt:sha(f),paths:out.paths,war:extra.length,patch:out.patch}));
})();