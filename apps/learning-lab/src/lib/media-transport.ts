import {isNetlifyRuntime} from "./hosting.ts";

// Bound binary responses beneath Netlify's buffered response limit even when
// the adapter base64-encodes the payload. Never truncate the original object.
export const NETLIFY_MEDIA_CHUNK=4*1024*1024;
type Asset={sizeBytes:number;mimeType:string};
type FetchMedia=(headers:Record<string,string>)=>Promise<Response>;
export async function privateMediaResponse(asset:Asset,range:string|null,fetchMedia:FetchMedia,netlify=isNetlifyRuntime()){
 const out=new Headers({"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Type":asset.mimeType,"Content-Disposition":"inline","Accept-Ranges":"bytes"});
 const headers:Record<string,string>={};
 if(!netlify){
  if(range){if(!/^bytes=(?:\d+-\d*|-\d+)$/.test(range))return new Response(null,{status:416,headers:out});headers.Range=range;}
  const r=await fetchMedia(headers);
  for(const k of ["content-range","content-length"])if(r.headers.has(k))out.set(k,r.headers.get(k)!);
  return new Response(r.body,{status:r.status,headers:out});
 }
 const size=asset.sizeBytes;
 if(!Number.isSafeInteger(size)||size<=0)throw Error("Invalid media receipt");
 const error=(status:number)=>{
  const h=new Headers(out);
  if(status===416)h.set("Content-Range","bytes */"+size);
  return new Response(null,{status,headers:h});
 };
 let start=0,end=size-1,partial=false;
 if(range!==null){
  const m=/^bytes=(?:(\d+)-(\d*)|-(\d+))$/.exec(range);
  if(!m)return error(416);
  if(m[3]!==undefined){
   const suffix=Number(m[3]);if(!Number.isSafeInteger(suffix)||suffix<=0)return error(416);
   start=Math.max(0,size-Math.min(suffix,NETLIFY_MEDIA_CHUNK));
  }else{
   start=Number(m[1]);
   if(!Number.isSafeInteger(start)||start>=size)return error(416);
   if(m[2]){
    const requested=Number(m[2]);if(!Number.isSafeInteger(requested)||requested<start)return error(416);
    end=Math.min(end,requested);
   }
   end=Math.min(end,start+NETLIFY_MEDIA_CHUNK-1);
  }
  partial=true;headers.Range="bytes="+start+"-"+end;
 }else if(size>NETLIFY_MEDIA_CHUNK){
  // 206 is valid only in reply to a range request. Explicitly refuse an
  // oversized whole-body request, rather than send a truncated 200.
  return error(413);
 }
 headers["Accept-Encoding"]="identity";
 const expected=end-start+1,expectedRange=partial?"bytes "+start+"-"+end+"/"+size:null;
 const r=await fetchMedia(headers);
 const length=r.headers.get("content-length");
 if(r.status!==(partial?206:200)||r.headers.get("content-range")!==expectedRange||
    (length!==null&&length!==String(expected))||!r.body){
  await r.body?.cancel().catch(()=>{});return error(502);
 }
 const bytes=new Uint8Array(expected),reader=r.body.getReader();let offset=0;
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   if(offset+value.byteLength>expected){await reader.cancel().catch(()=>{});return error(502);}
   bytes.set(value,offset);offset+=value.byteLength;
  }
 }catch{await reader.cancel().catch(()=>{});return error(502);}
 finally{reader.releaseLock();}
 if(offset!==expected)return error(502);
 out.set("Content-Length",String(expected));
 if(expectedRange)out.set("Content-Range",expectedRange);
 return new Response(bytes,{status:partial?206:200,headers:out});
}
