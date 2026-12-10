importScripts("extension/ove-worker-runtime.js");
const url=chrome.runtime.getURL("test.html"),route=u=>u===url?"fixture-call":null;
let start="2026-12-10T00:00:00.000Z",denied=false;
const context=s=>({ok:true,callId:"fixture-call",tabId:s.tab.id,documentId:s.documentId,callStartedAt:start});
const authorizeSource=async s=>!denied&&s.id===chrome.runtime.id&&s.url===url&&s.frameId===0&&s.documentId?context(s):{ok:false};
const one=SignalOvePresentationWorker.install({runtime:chrome.runtime,tabs:chrome.tabs,sourceRoute:route,authorizeSource,viewTimeoutMs:4000,menuTimeoutMs:1800});
chrome.runtime.onMessage.addListener((m,s,reply)=>{
 if(s.id!==chrome.runtime.id||s.url!==url||s.frameId!==0||!s.documentId)return;
 if(m?.type==="fixture-context"){reply(denied?{ok:false}:context(s));return false}
 if(m?.type==="fixture-new-call"){start="2026-12-10T00:05:00.000Z";reply(context(s));return false}
 if(m?.type==="fixture-deny"){denied=m.value===true;reply({denied});return false}
 if(m?.type==="fixture-menu-state"){reply(one.state());return false}
});
