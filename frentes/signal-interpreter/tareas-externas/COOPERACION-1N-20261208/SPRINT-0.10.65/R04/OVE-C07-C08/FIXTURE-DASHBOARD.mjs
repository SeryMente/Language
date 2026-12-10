import {createMenuDashboard} from "../ove-ui/menu-channel.mjs";
import {mountMenu} from "../ove-ui/presentation-status.mjs";
let panel=null;
const client=createMenuDashboard({runtime:chrome.runtime,onInvalidate:()=>panel?.invalidate(),timeoutMs:2300});
panel=mountMenu({doc:document,card:document.getElementById("card"),read:client.read,command:client.command});
document.getElementById("refresh").onclick=()=>void panel.refresh();
window.fixtureDashboard=()=>{const x=document.getElementById("si-ove-transcript-controls");return {title:x.querySelector("strong").textContent,detail:x.querySelector("small").textContent,restore:!x.querySelectorAll("button")[0].disabled,close:!x.querySelectorAll("button")[1].disabled,visible:document.visibilityState==="visible"}};
window.fixtureReady=true;
