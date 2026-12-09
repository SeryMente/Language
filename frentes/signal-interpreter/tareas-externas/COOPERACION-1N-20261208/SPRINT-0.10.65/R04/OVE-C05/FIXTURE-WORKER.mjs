import {createViewBroker} from "./extension/ove-ui/view-broker.mjs";
const url=chrome.runtime.getURL("test.html");
const broker=createViewBroker({runtime:chrome.runtime,tabs:chrome.tabs,sourceRoute:u=>u===url?"fixture-call":null,timeoutMs:5000});
chrome.runtime.onMessage.addListener((m,s,reply)=>{
 if(s.id!==chrome.runtime.id||s.url!==url||s.frameId!==0||!s.documentId||!Number.isSafeInteger(s.tab?.id))return;
 if(m?.type==="fixture-context"){reply({callId:"fixture-call",tabId:s.tab.id,documentId:s.documentId,callStartedAt:"2026-12-09T00:00:00.000Z"});return false}
 if(m?.type==="fixture-state"){reply(broker.state());return false}
});
