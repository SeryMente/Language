// Build only the OBS-owned supplement on an isolated exact base.
// No product checkout changes or external dependencies.
import {readFileSync as read,writeFileSync as write,mkdirSync,existsSync} from "node:fs";
import {join,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
const here=dirname(fileURLToPath(import.meta.url)),repo=process.argv[2],fixture=process.argv[3];
const base="6b7d9f50b149dd92cd0b5b73eab538ddaf79ff4d";
const sha=b=>createHash("sha256").update(b).digest("hex");
function git(args,cwd=repo,ok=[0]){const r=spawnSync("git",args,{cwd,encoding:null,maxBuffer:10*1024*1024});if(!ok.includes(r.status))throw Error("git "+args[0]+" "+String(r.stderr).slice(0,500));return r.stdout;}
function replaceOnce(s,a,b){if(s.split(a).length!==2)throw Error("anchor "+a.slice(0,70));return s.replace(a,b)}
function baseFile(path,expected){
 const raw=git(["show",base+":"+path]);if(expected&&git(["rev-parse",base+":"+path]).toString().trim()!==expected)throw Error("wrong blob "+path);return raw;
}
if(!repo||!fixture||existsSync(fixture))throw Error("new isolated fixture path required");
mkdirSync(join(fixture,"extension"),{recursive:true});mkdirSync(join(fixture,"tools"),{recursive:true});
git(["init","-q"],fixture);git(["config","--local","core.autocrlf","false"],fixture);
const relayPath="extension/observability-relay.js",relay=baseFile(relayPath,"ffc29b4e540978a1a0e37aae8797bb8eca90fe5f");
write(join(fixture,relayPath),relay);
for(const [name,blob] of [["observability-drive-context-test.mjs","c66643c65078d6f9c7b8f63f934402079534f8d0"],["observability-model-context-access.mjs",null]])write(join(fixture,"tools",name),baseFile("tools/"+name,blob));
const c02=join(here,"..","C02-R4-INTEGRACION","OBS-SI65-R04-C02.patch");
if(sha(read(c02))!=="e8bc7c6689c7a6acdff29667a61882469fcba51ec2680c1844e4a655724e7d62")throw Error("C02 pin");
git(["apply","--check","--include="+relayPath,c02],fixture);git(["apply","--include="+relayPath,c02],fixture);
const original=read(join(fixture,relayPath),"utf8");
git(["add","--",relayPath],fixture);
function module(name,imports,exports){
 let s=read(join(here,name),"utf8");for(const imp of imports)s=replaceOnce(s,imp+"\n","");
 s=s.replace(/^export (?=(?:function|const) )/gm,"");
 if(/^(?:import|export)\b/m.test(s))throw Error("unexpected module syntax "+name);
 for(const k of exports)if(!s.includes("function "+k+"(")&&!s.includes("const "+k+"="))throw Error("missing export "+k);
 return s+"\nreturn Object.freeze({"+exports.join(",")+"});\n";
}
const journal=module("rpc-journal.mjs",[],["createRpcJournal","projectRpcJournal","diagnoseRpc"]);
const summary=module("ac-c09-summary.mjs",[],["projectC09Summary","reprojectC09Summary"]);
const custody=module("rpc-custody.mjs",['import {createRpcJournal,projectRpcJournal} from "./rpc-journal.mjs";','import {projectC09Summary,reprojectC09Summary} from "./ac-c09-summary.mjs";'],["createRotatingRpcJournal","createRpcCustodian","projectRpcCut","LIMITS"]);
const indexed=module("rpc-indexed-custody.mjs",['import {createRpcCustodian,projectRpcCut} from "./rpc-custody.mjs";'],["createIndexedRpcCustodian","INDEX_KEYS"]);
const bundle='// Generated from pinned OBS C07/C10 modules; classic isolated extension context only.\n(function(global){"use strict";\nconst j=(function(){'+journal+'})();\nconst s=(function(){'+summary+'})();\nconst c=(function(){const {createRpcJournal,projectRpcJournal}=j;const {projectC09Summary,reprojectC09Summary}=s;'+custody+'})();\nconst a=(function(){const {createRpcCustodian,projectRpcCut}=c;'+indexed+'})();\nif(Object.hasOwn(global,"SignalObsRpcRuntime"))throw Error("duplicate OBS RPC runtime");\nObject.defineProperty(global,"SignalObsRpcRuntime",{value:Object.freeze({...j,...s,...c,...a}),writable:false,configurable:false});\n})(typeof self!=="undefined"?self:globalThis);\n';
write(join(fixture,"extension","obs-rpc-runtime.js"),bundle);
write(join(here,"obs-rpc-runtime.js"),bundle);
let changed=original;
const kind='rpc-journal-v1';
changed=replaceOnce(changed,'["observation-v1","model-context-access-v1","model-context-read-v1","legacy-ring-custody-v1"].includes(kind)','["observation-v1","model-context-access-v1","model-context-read-v1","legacy-ring-custody-v1","rpc-journal-v1"].includes(kind)');
changed=replaceOnce(changed,'if(kind==="legacy-ring-custody-v1"?(!logicalId||!legacyId(logicalId)):(logicalId&&!contextIdOk(logicalId)&&!/^context-[a-f0-9-]{36}-ack$/i.test(logicalId)))','if(kind==="rpc-journal-v1"?!/^rpc-[a-f0-9]{64}$/.test(logicalId||""):kind==="legacy-ring-custody-v1"?(!logicalId||!legacyId(logicalId)):(logicalId&&!contextIdOk(logicalId)&&!/^context-[a-f0-9-]{36}-ack$/i.test(logicalId)))');
const extra=read(join(here,"rpc-drive-region.js"),"utf8");
changed=replaceOnce(changed,"global.SignalObservabilityRelay={getStatus,",extra+"\nglobal.SignalObservabilityRelay={createRpcCustody,getStatus,");
write(join(fixture,relayPath),changed);
git(["add","-N","--","extension/obs-rpc-runtime.js"],fixture);
const patch=git(["diff","--no-ext-diff","--binary","--","extension"],fixture);
write(join(here,"OBS-SI65-R04-C10-SUPLEMENTO.patch"),patch);
const test=read(join(fixture,"tools","observability-drive-context-test.mjs"),"utf8");
let suite=replaceOnce(test,'const relay=fs.readFileSync(new URL("../extension/observability-relay.js",import.meta.url),"utf8");','const relay=fs.readFileSync(new URL("../extension/obs-rpc-runtime.js",import.meta.url),"utf8")+"\\n"+fs.readFileSync(new URL("../extension/observability-relay.js",import.meta.url),"utf8");');
suite=replaceOnce(suite,"keys.map(k=>[k,structuredClone(storage[k])])","keys.filter(k=>Object.hasOwn(storage,k)).map(k=>[k,structuredClone(storage[k])])");
suite=replaceOnce(suite,"box.self=box;vm.runInNewContext(relay,box);return box.SignalObservabilityRelay;","box.self=box;vm.runInNewContext(relay,box);Object.defineProperty(box.SignalObservabilityRelay,\"__fixtureRuntime\",{value:box.SignalObsRpcRuntime});return box.SignalObservabilityRelay;");
suite='import {fixtureMetadata} from "./fixture-indexed-metadata.mjs";\n'+suite;
suite=replaceOnce(suite,"const metadata=new Map(),legacyRows=[];", "const idx=fixtureMetadata();const metadata=new Map(),legacyRows=[];");
suite=replaceOnce(suite,"const box={chrome,crypto:webcrypto,TextEncoder,URL,AbortController,", "const box={chrome,crypto:webcrypto,TextEncoder,structuredClone,IDBKeyRange:idx.keyRange,URL,AbortController,");
suite=replaceOnce(suite,"KhoraTelemetryDB:{async getMetadata(k)","KhoraTelemetryDB:{open:idx.open,async getMetadata(k)");
suite=replaceOnce(suite,"return {files,bodies,storage,calls,metadata,legacyRows,add,m,a,instance,reader,", "return {idx,files,bodies,storage,calls,metadata,legacyRows,add,m,a,instance,reader,");
write(join(fixture,"tools","fixture-indexed-metadata.mjs"),read(join(here,"fixture-indexed-metadata.mjs")));
suite+="\n"+read(join(here,"rpc-drive-fixture-tail.mjs"),"utf8");
write(join(fixture,"tools","obs-rpc-drive-c10-test.mjs"),suite);
const inventory={base,relayBaseSha256:sha(relay),relayC02Sha256:sha(original),relayC10Sha256:sha(changed),runtimeSha256:sha(bundle),patchSha256:sha(patch),testSha256:sha(suite)};
write(join(here,"MONTAJE-C10.json"),JSON.stringify(inventory,null,2)+"\n");
console.log(JSON.stringify(inventory));
