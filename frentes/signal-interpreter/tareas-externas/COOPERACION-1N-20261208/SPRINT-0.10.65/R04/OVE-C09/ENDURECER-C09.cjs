(function harden(){
const fs=require("fs"),path=require("path"),crypto=require("crypto"),{spawnSync}=require("child_process");
const root=process.argv[2],w=path.join(root,"ENSAMBLAJE-NO-INSTALAR"),sha=p=>crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex"),read=p=>JSON.parse(fs.readFileSync(p)),check=(v,m)=>{if(!v)throw Error(m)};
const old=path.join(root,"RESULTADO-C09-MONTAJE.json"),oldPatch=path.join(root,"OVE-SI65-R04-C09-MONTAJE-DOCUMENTO-SUPLEMENTO.patch");
check(sha(old)==="1348ccf12032dcdfb799e5fea237fa1487a915e2869bdbd4b0fb2befacfd2774"&&sha(oldPatch)==="36db988c2ec90a12f93f56f97d3a151492f272c6a9108f2c88b1001592943746","Mount cut");
const a=read(old),p=read(path.join(root,"RECIBO-C09-COMPOSICION.json")).files;
for(const [n,v] of Object.entries(a.changed))check(sha(path.join(w,n))===v.after,"Mount "+n);
const dir=path.join(root,"PRE-ENDURECIMIENTO");fs.mkdirSync(dir);
function edit(n,fn){const f=path.join(w,n);check(sha(f)===a.changed[n].after,"Pin "+n);fs.copyFileSync(f,path.join(dir,path.basename(n)),fs.constants.COPYFILE_EXCL);let s=fs.readFileSync(f,"utf8");const r=(x,y)=>{check(s.split(x).length===2,"Anchor "+n+" "+x.slice(0,90));s=s.replace(x,y)};fn(r);fs.writeFileSync(f,s)}
const doc="extension/ove-ui/document-presentation.mjs",src="extension/ove-ui/source-view-bridge.mjs";
edit(doc,r=>{
 r('scopeSerial=0,refreshing=false,actionBusy=false;','scopeSerial=0,refreshing=false,actionBusy=false,visualKey=null,menuConnects=0,lastMenuConnectAt=-Infinity;');
 r('readContext:()=>placement.snapshot(),onGeometry:','readContext:()=>scope()?.featureEnabled===true?placement.snapshot():{verified:false,viewport:null,obstacles:[]},onGeometry:');
 r('(s.observationEnabled||s.featureEnabled||source.state().local)','(s.observationEnabled||s.featureEnabled)');
 r('const m=entry.readMenu(),s=scope(),b=source.state(),live=!!host?.getBinding?.(),on=','const m=entry.readMenu(),s=scope(),b=source.state();let live=false;try{live=!!host?.getBinding?.()}catch{}const on=');
 r('async function gesture(op,e){','function actionable(expected){const s=scope();return !!s&&s.epoch===expected&&s.featureEnabled&&s.overlaysEnabled&&!s.hidden&&!s.fullscreen&&!s.privacy}\n async function gesture(op,e){');
 r('&&await readyLayout()&&scope()?.epoch===s.epoch)return await entry.start(e);','&&source.retireInactiveBinding()&&await readyLayout()&&actionable(s.epoch))return await entry.start(e);');
 r('&&await readyLayout()&&scope()?.epoch===s.epoch){const b=source.state();','&&await readyLayout()&&actionable(s.epoch)){const b=source.state();');
 r('if(op==="stop"&&host?.getBinding?.())return entry.stop(e);','if(op==="stop"&&host?.getBinding?.()){const ok=entry.stop(e);if(ok)source.retireInactiveBinding();return ok}');
 r('function clear(){','function ensureMenu(){const t=clock();if(scope()&&!menu.state().ready&&menuConnects<3&&Number.isFinite(t)&&t-lastMenuConnectAt>=1000){lastMenuConnectAt=t;if(menu.connect())menuConnects++}}\n function syncVisual(){const s=scope();if(!s)return;const k=[s.featureEnabled,s.observationEnabled,s.overlaysEnabled,s.hidden,s.fullscreen,s.privacy].join("|");if(k!==visualKey){visualKey=k;placement.invalidate();refresh();if(needsPlacement())requestLayout();else releaseLayout()}}\n function clear(){');
 r('scopeSerial++;proof=null;epoch=null;pending=null;','scopeSerial++;proof=null;epoch=null;pending=null;visualKey=null;menuConnects=0;lastMenuConnectAt=-Infinity;');
 r('if(!scope()?.overlaysEnabled){placement.invalidate();removeControls()}\n   syncIndicator();paint();return true','if(!scope()?.overlaysEnabled||!scope()?.featureEnabled)removeControls();\n   syncVisual();syncIndicator();ensureMenu();if(!host?.getBinding?.())source.retireInactiveBinding();paint();return true');
 r('epoch=Object.freeze({});menu.connect();syncIndicator();if(needsPlacement())requestLayout()','epoch=Object.freeze({});ensureMenu();syncVisual();syncIndicator();if(needsPlacement())requestLayout()');
});
edit(src,r=>{
 r('registered=false;port=null;finishPending();remote?.focus?.finish(false);','registered=false;port=null;finishPending();remote?.focus?.finish(false);\n  if(local){try{if(local.view?.dispose?.()===true)local=null}catch{}}');
});
const touched=Object.keys(a.changed);
const git=(...args)=>spawnSync("git",["-C",w,"-c","core.autocrlf=false","-c","core.safecrlf=false",...args],{encoding:null,windowsHide:true,timeout:30000,maxBuffer:16*1024*1024}),ok=(q,n)=>{check(q.status===0&&!q.error,n+" "+String(q.stderr||q.error||"").slice(0,1300));return q.stdout};
for(const n of touched.filter(x=>/\.(js|mjs)$/.test(x))){const q=spawnSync(process.execPath,["--check",path.join(w,n)],{encoding:"utf8",windowsHide:true});check(q.status===0,"Syntax "+n+" "+q.stderr)}
for(const [n,h] of Object.entries(p))if(!touched.includes(n))check(sha(path.join(w,n))===h,"Peer changed "+n);
const patch=path.join(root,"OVE-SI65-R04-C09-MONTAJE-DOCUMENTO-FINAL.patch");
fs.writeFileSync(patch,ok(git("diff","--binary","--no-ext-diff","--",...touched),"Patch"),{flag:"wx"});
const changed=Object.fromEntries(touched.map(n=>[n,{before:p[n]??null,after:sha(path.join(w,n))}]));
ok(git("apply","--reverse","--check",patch),"Reverse check");ok(git("apply","--reverse",patch),"Reverse");
for(const n of touched)if(p[n])check(sha(path.join(w,n))===p[n],"Reverse "+n);
ok(git("apply","--check",patch),"Forward check");ok(git("apply",patch),"Forward");
for(const [n,x] of Object.entries(changed))check(sha(path.join(w,n))===x.after,"Forward "+n);
const info={...a,status:"DOCUMENT_MOUNT_HARDENED_NO_INSTALL",previous:sha(old),previousPatch:sha(oldPatch),changed,patch:sha(patch),changes:["Immediate visual epoch invalidation and feature visibility guard, bounded menu port reconnection on existing lifecycle, safe inactive binding retirement, explicit restart requires cleanup clear, local purge on unexpected broker disconnect."],qualification:"Exact isolated source wiring only, not installed or product-certified."};
const f=path.join(root,"RESULTADO-C09-MONTAJE-FINAL.json");fs.writeFileSync(f,JSON.stringify(info,null,2)+"\n",{flag:"wx"});console.log(JSON.stringify({stage:info.status,receipt:sha(f),patch:sha(patch),paths:touched.length,changes:info.changes}));
const names=["autoanswer-latency-regression-test.mjs","presence-guard-test.mjs","presence-connect-test.mjs","autoanswer-runtime-guard-test.mjs","overlay-activation-regression-test.mjs","transcription-disabled-regression-test.mjs","ove-r04-unit.mjs","ove-r04-view-unit.mjs"];
const logs=path.join(root,"SUITES");fs.mkdirSync(logs);const result=[];
for(const n of names){const source=path.join(w,"tools",n);check(fs.existsSync(source),"Suite "+n);const q=spawnSync(process.execPath,["tools/"+n],{cwd:w,windowsHide:true,encoding:"utf8",timeout:25000,maxBuffer:3*1024*1024});const f=path.join(logs,n+".json");fs.writeFileSync(f,JSON.stringify({suite:n,source:sha(source),exit:q.status,stdout:q.stdout||"",stderr:q.stderr||"",error:q.error?String(q.error):null},null,2)+"\n",{flag:"wx"});result.push({suite:n,status:q.status===0&&!q.error?"PASS":"FAIL",sha256:sha(f),tail:String(q.status===0?q.stdout:q.stderr).trim().slice(-750)})}
const s=path.join(root,"RESULTADO-SUITES-C09.json");fs.writeFileSync(s,JSON.stringify({passed:result.filter(x=>x.status==="PASS").length,total:result.length,suites:result},null,2)+"\n",{flag:"wx"});console.log(JSON.stringify({stage:"SUITES",sha:sha(s),results:result.map(x=>({name:x.suite,status:x.status,tail:x.tail}))}));
})();