(function compose(){
const fs=require("fs"),path=require("path"),crypto=require("crypto"),{execFile,spawnSync}=require("child_process");
const [root,l]=process.argv.slice(2),c8=path.resolve(root,"../C08-MONTAJE-WORKER-NO-INSTALAR"),old=path.join(c8,"ENSAMBLAJE-NO-INSTALAR"),work=path.join(root,"ENSAMBLAJE-NO-INSTALAR");
const sha=p=>crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex"),read=p=>JSON.parse(fs.readFileSync(p)),check=(x,m)=>{if(!x)throw Error(m)},blob=b=>crypto.createHash("sha1").update("blob "+b.length+"\0").update(b).digest("hex");
const r8=read(path.join(c8,"RECIBO-C08-OVE-R04.json")),p=read(path.join(c8,"PREMONTAJE-INVENTARIO.json")),a=read(path.join(c8,"RESULTADO-MONTAJE-PREPARACION.json"));
check(sha(path.join(c8,"RECIBO-C08-OVE-R04.json"))==="ff75bed3493bac28109e92c37fbf0d4e2176cef06cc1f4c96f6e4716e8b20d60"&&sha(path.join(c8,"RECIBO-CAS-C07-C08.json"))&&read(path.join(c8,"RECIBO-CAS-C07-C08.json")).status==="PASS","C08 handoff");
check(sha(path.join(c8,"PREMONTAJE-INVENTARIO.json"))==="9a7e8f8fcf14adfad8e9f33706c6a7a790255a82308046cce098335702931b29"&&sha(path.join(c8,"RESULTADO-MONTAJE-PREPARACION.json"))==="d7d2e50d11ea8655b716738436cff4a56b7704bb9ccf947ef102727d6930a318","C08 evidence");
const files={...p.files,...Object.fromEntries(Object.entries(a.changed).map(([n,x])=>[n,x.after]))};
fs.mkdirSync(work);
for(const [n,h] of Object.entries(files)){const src=path.join(old,n),dst=path.join(work,n);check(sha(src)===h,"C08 source "+n);fs.mkdirSync(path.dirname(dst),{recursive:true});fs.copyFileSync(src,dst,fs.constants.COPYFILE_EXCL)}
const git=(...args)=>spawnSync("git",["-C",work,"-c","core.autocrlf=false","-c","core.safecrlf=false",...args],{encoding:"utf8",windowsHide:true,timeout:30000,maxBuffer:8*1024*1024});
const ok=(q,m)=>{check(q.status===0&&!q.error,m+" "+String(q.stderr||q.error||"").slice(0,1600));return q.stdout};
ok(git("init","--quiet"),"Init");ok(git("add","--all"),"Stage C08");
const obs=path.join(l,"frentes/observabilidad/tareas-externas/OBS-SPRINT-065-20261209"),oldPatch=path.join(obs,"C09-R4-ARCHIVO/OBS-SI65-R04-C09-SUPLEMENTO.patch"),newPatch=path.join(obs,"C10-R4-INDICE/OBS-SI65-R04-C10-SUPLEMENTO.patch"),newReceipt=path.join(obs,"C10-R4-INDICE/RECIBO-C10.json");
check(sha(oldPatch)==="c2c161738a1ccfd420712c646cc7c667ccabf8ab193ed9a07af7bfb7815376fb"&&sha(newPatch)==="562351be44a2b07ed0a37631c8495f46f8a3aa4d8d44caf0c09b5ad48165cf67"&&sha(newReceipt)==="ad440dc7ded2056dcab995441fba111c50174501ddc26aee4e51e1c586e37974","OBS pins");
const paths=p=>ok(git("apply","--numstat",p),"Paths").trim().split(/\r?\n/).filter(Boolean).map(x=>x.split("\t")[2]);
const obsPaths=[...new Set([...paths(oldPatch),...paths(newPatch)])];check(obsPaths.length===2,"OBS paths");
ok(git("apply","--reverse","--check",oldPatch),"Reverse OBS C09 check");ok(git("apply","--reverse",oldPatch),"Reverse OBS C09");ok(git("apply","--check",newPatch),"OBS C10 check");ok(git("apply",newPatch),"OBS C10 apply");
console.log(JSON.stringify({stage:"OBS_C10_REPLACED",paths:obsPaths}));
const repo="repos/SeryMente/signal-interpreter",base="6b7d9f50b149dd92cd0b5b73eab538ddaf79ff4d",prior="7ec4ba32fcc09f2eca10260b6bfb8891b6eb8664",head="91ee44f10b4ddf1e3593e976e02d4486cc16c6bb";
function api(s){return new Promise((res,rej)=>execFile("gh",["api",s],{encoding:"utf8",windowsHide:true,timeout:45000,maxBuffer:12*1024*1024},(e,stdout,stderr)=>{if(e)rej(Error(String(stderr||e.message)));else try{res(JSON.parse(stdout))}catch(x){rej(x)}}))}
async function main(){
 const [cmp,delta]=await Promise.all([api(repo+"/compare/"+base+"..."+head),api(repo+"/compare/"+prior+"..."+head)]);
 const allowed=["extension/tra-opi/call-document.js","extension/tra-opi/live-broker.js","extension/tra-opi/live-controller.mjs","extension/tra-opi/protocol.js","extension/tra-opi/semantic-renderer.mjs","extension/tra-opi/session-view-owner.mjs","extension/tra-opi/view-wire.mjs","tools/tra-opi/live-broker.test.mjs","tools/tra-opi/live-controller.test.mjs","tools/tra-opi/relay-admission.test.mjs","tools/tra-opi/relay-handler.mjs","tools/tra-opi/relay-service.mjs","tools/tra-opi/session-view-owner.test.mjs","tools/tra-opi/source-context.test.mjs"];
 check(cmp.files.length===14&&cmp.files.every(x=>allowed.includes(x.filename)&&/^[0-9a-f]{40}$/.test(x.sha))&&delta.files.length===7&&delta.files.every(x=>allowed.includes(x.filename)),"TRA scope");
 check(!obsPaths.some(x=>allowed.includes(x)),"Peer overlap");
 const adoption=[];
 let i=0;
 await Promise.all(Array.from({length:4},async()=>{while(i<cmp.files.length){
  const f=cmp.files[i++],n=f.filename,dst=path.join(work,n),exists=fs.existsSync(dst),before=exists?sha(dst):null;
  if(exists&&blob(fs.readFileSync(dst))===f.sha){adoption.push({path:n,blob:f.sha,before,after:before,unchanged:true});continue}
  check(delta.files.some(x=>x.filename===n&&x.sha===f.sha),"Unapproved TRA changed file "+n);
  check(before===(files[n]??null),"Local TRA preimage "+n);
  const x=await api(repo+"/contents/"+n+"?ref="+head),b=Buffer.from(x.content,"base64");
  check(x.sha===f.sha&&blob(b)===f.sha,"TRA blob "+n);fs.mkdirSync(path.dirname(dst),{recursive:true});fs.writeFileSync(dst,b);
  adoption.push({path:n,blob:f.sha,before,after:sha(dst),unchanged:false});
 }}));
 check(adoption.length===14&&adoption.filter(x=>!x.unchanged).length===7,"TRA exact seven changes");
 const changed=new Set([...obsPaths,...adoption.filter(x=>!x.unchanged).map(x=>x.path)]);
 for(const [n,h] of Object.entries(files))if(!changed.has(n))check(sha(path.join(work,n))===h,"Unrelated mutation "+n);
 const manifest=Object.fromEntries([...new Set([...Object.keys(files),...allowed,...obsPaths])].sort().map(n=>[n,sha(path.join(work,n))]));
 const out={status:"COMPOSED_EXACT_NO_INSTALL",base,priorC08:r8.patch.sha256,obs:{replaced:"C09",patch:sha(newPatch),receipt:sha(newReceipt),paths:obsPaths.map(n=>({path:n,before:files[n]??null,after:manifest[n]}))},tra:{sha:head,prior,files:adoption.sort((a,b)=>a.path.localeCompare(b.path))},files:manifest,untouched:Object.keys(files).filter(n=>!changed.has(n)).length,qualification:"Exact isolated composition, no product mount or CI acceptance yet."};
 const f=path.join(root,"RECIBO-C09-COMPOSICION.json");fs.writeFileSync(f,JSON.stringify(out,null,2)+"\n",{flag:"wx"});
 ok(git("add","--all"),"Stage recomposition");
 console.log(JSON.stringify({stage:out.status,receipt:sha(f),paths:Object.keys(manifest).length,untouched:out.untouched,obs:out.obs.paths,traChanged:adoption.filter(x=>!x.unchanged).map(x=>x.path)}))
}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
})();