import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import sharp from "sharp";
const app=new URL("../",import.meta.url),read=p=>readFileSync(new URL(p,app));
const assets="public/abdf/",navy=[20,43,69],legacy=[36,73,180];
const icons={"favicon-16.png":16,"favicon-32.png":32,"favicon-48.png":48,"apple-touch-icon.png":180,"icon-192.png":192,"icon-512.png":512,"maskable-512.png":512};
test("navy is consistent in theme, CSS, brand vectors, and public cache version",()=>{
 for(const p of ["src/app/globals.css","src/app/layout.tsx","src/app/manifest.ts",...["favicon.svg","logo.svg","maskable.svg","simbolo.svg"].map(n=>assets+n)]){
  const s=read(p).toString("utf8");assert.match(s,/#142B45/i,p);assert.doesNotMatch(s,/#(?:2449B4|18358C|8CA9FA)/i,p);
 }
 assert.match(read("public/sw.js").toString("utf8"),/abdf-public-assets-v2/);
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
