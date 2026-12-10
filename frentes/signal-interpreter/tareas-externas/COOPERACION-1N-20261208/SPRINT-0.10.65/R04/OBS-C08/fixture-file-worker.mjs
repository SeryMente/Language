import {readFileSync,writeFileSync,renameSync} from "node:fs";
import {createChromeRpcCustodian,KEY} from "./rpc-chrome-custody.mjs";
const [file,cutPath,ackPath]=process.argv.slice(2);
function read(){try{return JSON.parse(readFileSync(file,"utf8"))}catch(e){if(e.code==="ENOENT")return {};throw e}}
// Isolated fixture emulates the Promise contract of Chrome storage on a
// real temporary file. It is NOT Chrome storage or a power-loss guarantee.
const storage={async get(keys){const all=read();return Object.fromEntries(keys.filter(k=>Object.hasOwn(all,k)).map(k=>[k,all[k]]))},
 async set(values){const all={...read(),...values};writeFileSync(file+".tmp",JSON.stringify(all));renameSync(file+".tmp",file)}};
const cut=JSON.parse(readFileSync(cutPath,"utf8")),c=createChromeRpcCustodian({storage,admit:x=>x.source===cut.source&&x.processEpoch===cut.processEpoch});
if(!c.offer(cut).ok)throw Error("cut not admitted");
const r=await c.drain();writeFileSync(ackPath,JSON.stringify(r));if(r.status!=="READBACK_VERIFIED"||r.acks.length!==1)process.exitCode=1;
