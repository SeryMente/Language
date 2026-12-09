import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const root=process.argv[2];if(!root)throw Error("isolated exact product tree required");
const here=path.dirname(fileURLToPath(import.meta.url));
const base=JSON.parse(fs.readFileSync(path.join(here,"BASE.json"),"utf8"));
const sha=b=>createHash("sha256").update(b).digest("hex");
const gitBlob=b=>createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
for(const x of base.sources){const p=path.join(root,x.path);if(gitBlob(fs.readFileSync(p))!==x.blob)throw Error("base mismatch "+x.path);}
for(const p of ["extension/observability-relay.js","extension/ui/popup.js","tools/observability-model-context-access.mjs","tools/observability-static-audit.mjs","tools/observability-drive-context-test.mjs"]){fs.copyFileSync(path.join(here,"candidate",p),path.join(root,p));}
const inventory=path.join(root,"payload-sha256.json"),j=JSON.parse(fs.readFileSync(inventory,"utf8"));
for(const p of ["extension/observability-relay.js","extension/ui/popup.js"]){const x=j.files.filter(e=>e.path===p);if(x.length!==1)throw Error("inventory path "+p);x[0].sha256=sha(fs.readFileSync(path.join(root,p))).toUpperCase();}
fs.writeFileSync(inventory,JSON.stringify(j,null,2)+"\n");
for(const p of ["extension/observability-relay.js","extension/ui/popup.js","tools/observability-model-context-access.mjs","tools/observability-static-audit.mjs","tools/observability-drive-context-test.mjs"])execFileSync(process.execPath,["--check",path.join(root,p)],{stdio:"inherit"});
execFileSync(process.execPath,["tools/observability-drive-context-test.mjs"],{cwd:root,stdio:"inherit"});
console.log(JSON.stringify({status:"ISOLATED_TESTS_PASS",base:base.commit,files:["extension/observability-relay.js","extension/ui/popup.js","payload-sha256.json","tools/observability-model-context-access.mjs","tools/observability-static-audit.mjs","tools/observability-drive-context-test.mjs"].map(p=>({path:p,sha256:sha(fs.readFileSync(path.join(root,p)))})),inventory:j.files.length,productIntegration:false,liveDrive:false}));
