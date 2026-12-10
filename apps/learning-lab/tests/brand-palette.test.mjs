import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {runInNewContext} from "node:vm";
import sharp from "sharp";
const app=new URL("../",import.meta.url),read=p=>readFileSync(new URL(p,app));
const assets="public/abdf/",navy=[20,43,69],legacy=[36,73,180];
const icons={"favicon-16.png":16,"favicon-32.png":32,"favicon-48.png":48,"apple-touch-icon.png":180,"icon-192.png":192,"icon-512.png":512,"maskable-512.png":512};
test("navy is consistent in theme, CSS, brand vectors, and public cache version",()=>{
 for(const p of ["src/app/globals.css","src/app/layout.tsx","src/app/manifest.ts",...["favicon.svg","logo.svg","maskable.svg","simbolo.svg"].map(n=>assets+n)]){
  const s=read(p).toString("utf8");assert.match(s,/#142B45/i,p);assert.doesNotMatch(s,/#(?:2449B4|18358C|8CA9FA)/i,p);
 }
 assert.match(read("public/sw.js").toString("utf8"),/abdf-public-assets-v4/);
});
test("all raster brand assets retain their dimensions and use navy rather than royal blue",async()=>{
 for(const [name,size] of Object.entries(icons)){
  const {data,info}=await sharp(read(assets+name)).ensureAlpha().raw().toBuffer({resolveWithObject:true});assert.equal(info.width,size);assert.equal(info.height,size);let n=0,old=0;
  for(let i=0;i<data.length;i+=4){if(data[i+3]!==255)continue;if(navy.every((v,j)=>data[i+j]===v))n++;if(legacy.every((v,j)=>data[i+j]===v))old++;}
  assert.ok(n>size*size*.1,name+" missing navy");assert.equal(old,0,name+" legacy pixels");
 }
 const ico=read(assets+"favicon.ico");assert.equal(ico.readUInt16LE(2),1);assert.equal(ico.readUInt16LE(4),3);for(let i=0;i<3;i++){const pos=6+i*16,size=ico[pos],offset=ico.readUInt32LE(pos+12),len=ico.readUInt32LE(pos+8);assert.equal(size,[16,32,48][i]);assert.deepEqual(ico.subarray(offset,offset+len),read(assets+"favicon-"+size+".png"));}
});
const rgb=hex=>hex.match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
const lum=h=>rgb(h).reduce((a,x,i)=>a+x*[.2126,.7152,.0722][i],0);
const contrast=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
test("navy text and main control colors satisfy 4.5:1 contrast",()=>{for(const [a,b] of [["142B45","FFFFFF"],["142B45","F8F7F2"],["203B5E","FFFFFF"],["18202D","F8F7F2"],["4B596A","F8F7F2"]])assert.ok(contrast(a,b)>=4.5,a+"/"+b)});

test("PWA caches only public assets, validates responses and falls back only to its current cache",async()=>{
 const origin="https://abdf.invalid",name="abdf-public-assets-v4",handlers=new Map(),stores=new Map(),deleted=[],calls=[];
 const makeCache=()=>{const data=new Map();return{data,async put(r,v){data.set(r.url,v.clone());},async match(r){return data.get(r.url)?.clone();}};};
 const caches={async open(k){if(!stores.has(k))stores.set(k,makeCache());return stores.get(k);},async keys(){return [...stores.keys()];},async delete(k){deleted.push(k);return stores.delete(k);},async match(){throw Error("Cross-cache lookup forbidden");}};
 const other=await caches.open("unrelated-cache");await other.put(new Request(origin+"/abdf/logo.svg"),new Response("unrelated"));
 await caches.open("abdf-public-assets-v2");await caches.open("abdf-public-assets-v3");await caches.open("learning-lab-shell-old");
 let response=()=>new Response("public",{headers:{"Cache-Control":"public, max-age=60"}}),offline=false,installed=false,claimed=false;
 const self={location:{origin},addEventListener(k,fn){handlers.set(k,fn);},async skipWaiting(){installed=true;},clients:{async claim(){claimed=true;}}};
 runInNewContext(read("public/sw.js").toString("utf8"),{self,caches,URL,Request,Response,fetch:async r=>{calls.push(r.url);if(offline)throw Error("offline");return response(r);}});
 const dispatch=async(kind,request)=>{const waits=[];let result;handlers.get(kind)({request,waitUntil:p=>waits.push(p),respondWith:p=>{result=p;}});const value=result?await result:undefined;await Promise.all(waits);return value;};
 await dispatch("install");assert.equal(installed,true);
 await dispatch("activate");assert.equal(claimed,true);assert.deepEqual(deleted.sort(),["abdf-public-assets-v2","abdf-public-assets-v3","learning-lab-shell-old"]);
 assert.ok(stores.has("unrelated-cache"));const current=await caches.open(name);assert.equal(current.data.size,9);
 const before=calls.length;
 for(const request of [new Request(origin+"/api/practice/report"),new Request(origin+"/api/history/audio/private"),new Request(origin+"/expediente"),new Request(origin+"/entrega"),new Request(origin+"/abdf/logo.svg?token=fixture"),new Request(origin+"/abdf/logo.svg",{method:"POST"}),new Request(origin+"/abdf/logo.svg",{headers:{Authorization:"Bearer fixture"}}),new Request(origin+"/abdf/logo.svg",{headers:{Range:"bytes=0-1"}}),new Request("https://other.invalid/abdf/logo.svg"),{url:origin+"/abdf/logo.svg",method:"GET",mode:"navigate",headers:new Headers()}]){
  assert.equal(await dispatch("fetch",request),undefined);
 }
 assert.equal(calls.length,before);
 for(const [i,headers,status,redirected] of [[0,{"Cache-Control":"private"},200,false],[1,{"Cache-Control":"no-store"},200,false],[2,{},206,false],[3,{"Vary":"*"},200,false],[4,{},200,true]]){
  const req=new Request(origin+"/_next/static/blocked-"+i+".js");response=()=>{const r=new Response("not-cacheable",{status,headers});if(redirected)Object.defineProperty(r,"redirected",{value:true});return r;};
  assert.equal(await (await dispatch("fetch",req)).text(),"not-cacheable");assert.equal(current.data.has(req.url),false);
 }
 const req=new Request(origin+"/_next/static/test.js");response=()=>new Response("verified public chunk");assert.equal(await (await dispatch("fetch",req)).text(),"verified public chunk");
 offline=true;assert.equal(await (await dispatch("fetch",req)).text(),"verified public chunk");assert.equal(await (await dispatch("fetch",new Request(origin+"/abdf/logo.svg"))).text(),"public");
 const unrelated=new Request(origin+"/_next/static/unrelated.js");await other.put(unrelated,new Response("not ours"));assert.equal((await dispatch("fetch",unrelated)).type,"error");
 assert.equal([...current.data.keys()].some(url=>url.includes("/api/")||url.includes("/expediente")),false);
});

test("ABDF uses its existing own iconography without changing labels or warm neutral notices",()=>{
 const glyphs=["objetivo","grabar","muestras","mensajes","expediente","vocabulario","publicar"];
 const css=read("src/app/globals.css").toString("utf8");
 const components=["PilotWorkspace","PilotHistoryPanel","PilotExchangePanel","PilotGoalsPanel"].map(x=>read("src/app/components/"+x+".tsx").toString("utf8")).join("\n");
 for(const n of glyphs){assert.ok(css.includes('url("/abdf/iconos/'+n+'.svg")'));assert.ok(components.includes('aria-hidden="true" className="abdf-icon" data-glyph="'+n+'"'));assert.match(read(assets+"iconos/"+n+".svg").toString("utf8"),/viewBox="0 0 24 24"/);}
 assert.match(css,/background-color:currentColor;[^}]*mask:var\(--abdf-glyph\)/);
 assert.doesNotMatch(css,/#(?:d6ad70|8a642d|f6eedf|e8d9b9|fcf7ea|765b31)\b/i);
 assert.ok(contrast("142B45","EFF4FA")>=4.5);assert.ok(contrast("203B5E","EFF4FA")>=4.5);
});

test("approved ABDF brand archive assets are byte-exact and all 16 glyphs are mapped",()=>{
 const f=JSON.parse(read("tests/fixtures/abdf-brand-assets.json"));assert.equal(f.sourceArchive,"ABDF-MARCA-UX-20261204.zip");assert.equal(f.archiveSHA256,"ccff0ea94bc7ee9616a5a9e45644bce4024d95ce0ad6aff8acbf0c75a7fb45f7");assert.equal(f.assets.length,34);assert.equal(new Set(f.assets.map(x=>x.source)).size,34);assert.equal(new Set(f.assets.map(x=>x.path)).size,34);
 const expected=["agenda","areas","detener","ejercicios","expediente","grabar","importar","laboratorio","mensajes","muestras","objetivo","publicar","repetir","reproducir","seguimiento","vocabulario"];const glyphs=f.assets.filter(x=>x.path.includes("/iconos/"));assert.deepEqual(glyphs.map(x=>x.path.split("/").pop().replace(/\.svg$/,"")).sort(),expected.sort());const css=read("src/app/globals.css").toString("utf8");
 for(const x of f.assets){assert.match(x.path,/^public\/abdf\/(?:iconos\/)?[a-z0-9-]+\.(?:svg|png|ico)$/);const b=read(x.path);assert.equal(b.length,x.size,x.path);assert.equal(createHash("sha256").update(b).digest("hex"),x.sha256,x.path);if(x.path.endsWith(".svg")){assert.doesNotMatch(b.toString(),/<script|<foreignObject|\bonload\s*=|\bhref\s*=/i);}}
 for(const n of expected){assert.ok(css.includes('url("/abdf/iconos/'+n+'.svg")'));assert.match(read(assets+"iconos/"+n+".svg").toString(),/viewBox="0 0 24 24"/);}
});
