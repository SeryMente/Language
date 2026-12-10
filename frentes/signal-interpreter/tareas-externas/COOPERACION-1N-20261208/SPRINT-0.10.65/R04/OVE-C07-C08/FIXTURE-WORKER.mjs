import {createViewBroker} from "./extension/ove-ui/view-broker.mjs";
import {createMenuBroker} from "./extension/ove-ui/menu-channel.mjs";
const url=chrome.runtime.getURL("test.html"),route=u=>u===url?"fixture-call":null;
const context=s=>({ok:true,callId:"fixture-call",tabId:s.tab.id,documentId:s.documentId,callStartedAt:"2026-12-10T00:00:00.000Z"});
createViewBroker({runtime:chrome.runtime,tabs:chrome.tabs,sourceRoute:route,timeoutMs:4000});
const menu=createMenuBroker({runtime:chrome.runtime,tabs:chrome.tabs,sourceRoute:route,authorizeSource:async s=>s.url===url&&s.id===chrome.runtime.id&&s.frameId===0?context(s):{ok:false},timeoutMs:1800});
chrome.runtime.onMessage.addListener((m,s,reply)=>{
 if(s.id!==chrome.runtime.id||s.url!==url||s.frameId!==0||!s.documentId)return;
 if(m?.type==="fixture-context"){reply(context(s));return false}
 if(m?.type==="fixture-menu-state"){reply(menu.state());return false}
});
