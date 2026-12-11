import fs from "node:fs";
import path from "node:path";
import {createHash} from "node:crypto";
// CI-only preparation of the existing TRN-11 test. Never changes its source,
// product, real state, provider, or physical mic. Run on a disposable checkout.
const root=path.resolve(process.argv[2]||".");
const original=path.join(root,"tools/tra-opi/source-context.test.mjs");
const expected="ed1611f98d699682281d2b5d0fc987bd40eb8e91fc204d8f93d9138b5ee220f9";
const hash=s=>createHash("sha256").update(s).digest("hex");
const bytes=fs.readFileSync(original);if(hash(bytes)!==expected)throw Error("TRA C02 native harness preimage");
const text=bytes.toString("utf8"),anchor='   console.log("TRA_SPA_NATIVE_SAME_DOCUMENT=PASS");';
const addition=String.raw`
   // C17: same real packaged source and worker, no extra browser or provider.
   // Enable presentation only in this isolated synthetic fixture. Neither a
   // provider grant nor capture is configured. Never write effectifState.
   const beforeCfg=await control.evaluate(async()=> (await chrome.storage.local.get("effectifConfig")).effectifConfig);
   const beforeTabs=await control.evaluate(async()=> (await chrome.tabs.query({})).map(t=>t.id).sort((a,b)=>a-b));
   try{
     await control.evaluate(async c=>chrome.storage.local.set({effectifConfig:{...c,autoAnswerEnabled:false,transcriptionAvailable:true,transcriptionEnabled:true,overlaysGlobalEnabled:true}}),beforeCfg);
     await page.bringToFront();
     const panel=()=>{const x=document.getElementById("signal-interpreter-transcript-actions");if(!x)return false;const r=x.getBoundingClientRect();return !x.inert&&getComputedStyle(x).visibility==="visible"&&r.width>0&&r.height>0&&r.left>=0&&r.top>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1};
     await page.waitForFunction(panel,{},{timeout:15000});
     assert.equal(await page.locator("#signal-interpreter-transcript-actions").count(),1);
     const nativeWorkerUrl=new URL(manifest.background.service_worker,"chrome-extension://"+id+"/").href;
     assert.ok(ctx.serviceWorkers().some(w=>w.url()===nativeWorkerUrl),"exact manifest worker");
     // A register-only presentation port is not a TRA session/start/grant.
     // No open, claim, wire, tab command, or fake authorization is sent.
     const registration=await control.evaluate(async ({tabId,docId,callId})=>{
       const s=(await chrome.storage.local.get("effectifState")).effectifState;
       if(s?.callId!==callId||s.callSourceTabId!==tabId||!Number.isFinite(Date.parse(s.callStartedAt)))return {ok:false,reason:"call-state"};
       const rows=await chrome.scripting.executeScript({target:{tabId,documentIds:[docId]},world:"ISOLATED",args:[{tabId,documentId:docId,callId,callStartedAt:s.callStartedAt,sessionId:"fixture-c17-register-only",generation:1}],func:b=>new Promise(resolve=>{
         const p=chrome.runtime.connect({name:"signal-ove-source/v1"});let done=false;
         const finish=(ok,reason)=>{if(done)return;done=true;clearTimeout(timer);try{p.disconnect()}catch{}resolve({ok,reason})};
         const timer=setTimeout(()=>finish(false,"timeout"),4000);
         p.onDisconnect.addListener(()=>finish(false,"disconnect"));
         p.onMessage.addListener(m=>{if(m?.type==="registered")finish(m.binding?.documentId===b.documentId&&m.binding?.callId===b.callId&&m.binding?.callStartedAt===b.callStartedAt,"registered")});
         p.postMessage({type:"register",binding:b});
       })});
       return rows.length===1&&rows[0].documentId===docId&&rows[0].frameId===0?rows[0].result:{ok:false,reason:"document"};
     },{tabId,docId:initialDoc.documentId,callId:result.callId});
     assert.equal(registration?.ok,true,"OVE source broker: "+registration?.reason);
     await control.bringToFront();
     const menu=await control.evaluate(()=>new Promise(resolve=>{
       const p=chrome.runtime.connect({name:"signal-ove-menu-dashboard/v1"});let done=false;
       const finish=q=>{if(done)return;done=true;clearTimeout(timer);try{p.disconnect()}catch{}resolve(q)};
       const timer=setTimeout(()=>finish({ok:false,reason:"timeout"}),6000);
       p.onDisconnect.addListener(()=>finish({ok:false,reason:"disconnect"}));
       p.onMessage.addListener(m=>{if(m?.type==="result"&&m.n===1)finish({ok:m.ok,wire:m.wire})});
       p.postMessage({type:"read",n:1});
     }));
     assert.equal(menu?.ok,true,"actual dashboard/source menu read");
     assert.equal(menu.wire?.v,1);assert.equal(menu.wire?.restore,false);assert.equal(menu.wire?.close,false);assert.notEqual(menu.wire?.s,"ACTIVE");
     const afterTabs=await control.evaluate(async()=> (await chrome.tabs.query({})).map(t=>t.id).sort((a,b)=>a-b));
     assert.deepEqual(afterTabs,beforeTabs,"presentation-only registration/read creates no tab");
     console.log("OVE_C17_NATIVE_MOUNT_AND_PORTS=PASS; same document, visible independent panel, exact worker, read-only menu/source registration, no grant/capture/tab command");
   }finally{
     await control.evaluate(async c=>chrome.storage.local.set({effectifConfig:c}),beforeCfg);
     await page.bringToFront();
   }
   await page.waitForFunction(()=>{const x=document.getElementById("signal-interpreter-transcript-actions");return !x||x.inert||getComputedStyle(x).visibility!=="visible"},{},{timeout:8000});
   console.log("OVE_C17_NATIVE_DISABLED_CLEARS_PANEL=PASS");
`;
if(text.split(anchor).length!==2)throw Error("Unique TRA anchor missing");
const oldTimeout='{timeout:90000},async()=>{';
if(text.split(oldTimeout).length!==2)throw Error("Native test timeout anchor");
const out=text.replace(anchor,anchor+addition).replace(oldTimeout,'{timeout:150000},async()=>{');
const target=path.join(root,"tools/tra-opi/source-context.ove-c17.test.mjs");
if(fs.existsSync(target))throw Error("Diagnostic output already exists");
fs.writeFileSync(target,out,{flag:"wx"});
if(hash(fs.readFileSync(original))!==expected)throw Error("Original changed");
console.log(JSON.stringify({sourceSha256:expected,diagnosticSha256:hash(fs.readFileSync(target)),output:"tools/tra-opi/source-context.ove-c17.test.mjs",status:"PREPARED_NOT_NATIVE_TESTED",run:"TRA_PLAYWRIGHT_MODULE=<existing pinned Playwright path> node --test --test-concurrency=1 --test-name-pattern='^TRN-11 Chromium source document' tools/tra-opi/source-context.ove-c17.test.mjs"}));
