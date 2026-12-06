// Synthetic provider for local tests only; not imported by the application.
import {createHash} from "node:crypto";
export const rootId="fixture_drive_root_0001";
export const studentId="5d15fbaa-7ea9-43f4-9f9d-e5f09cc442e1";
export const otherId="be03f73d-c52e-44b9-a42e-d49e247e3d81";
export const sha=b=>createHash("sha256").update(b).digest("hex");
export function wav(samples=12000){
 const data=Buffer.alloc(44+samples*2);
 data.write("RIFF",0);data.writeUInt32LE(data.length-8,4);data.write("WAVEfmt ",8);data.writeUInt32LE(16,16);data.writeUInt16LE(1,20);data.writeUInt16LE(1,22);data.writeUInt32LE(16000,24);data.writeUInt32LE(32000,28);data.writeUInt16LE(2,32);data.writeUInt16LE(16,34);data.write("data",36);data.writeUInt32LE(samples*2,40);
 for(let i=0;i<samples;i++)data.writeInt16LE(Math.round(1800*Math.sin(i*2*Math.PI*440/16000)),44+i*2);
 return data;
}
export function createMockDrive(){
 let counter=0;const objects=new Map(),uploads=new Map();const controls={beforeAtomicCreate:null,failAtomicBefore:false,failAtomicAfter:false,hideAtomicFromList:false,afterMissingMeta:null};
 const root={id:rootId,name:"ABDF fixture",mimeType:"application/vnd.google-apps.folder",shared:false,trashed:false,permissions:[{type:"user",role:"owner"}]};
 const createId=()=> "fixture_file_"+String(++counter).padStart(6,"0");
 const metadata=(m,bytes)=>({...m,id:m.id||createId(),parents:m.parents||[rootId],shared:false,trashed:false,createdTime:new Date().toISOString(),size:String(bytes.length),sha256Checksum:sha(bytes),permissions:[{type:"user",role:"owner"}]});
 const response=(v,status=200,headers={})=>new Response(JSON.stringify(v),{status,headers:{"Content-Type":"application/json",...headers}});
 const empty=(status,headers={})=>new Response(null,{status,headers});
 function putObject(m,bytes){const data=Buffer.from(bytes);const meta=metadata(m,data);objects.set(meta.id,{meta,bytes:data});return meta;}
 const fetch=async(input,init={})=>{
  const u=new URL(typeof input==="string"?input:input.url),method=init.method||"GET",h=new Headers(init.headers);
  if(u.hostname==="oauth2.googleapis.com"&&u.pathname==="/token")return response({access_token:"fixture-access",expires_in:3600});
  if(u.hostname!=="www.googleapis.com")throw new Error("Fixture refuses network "+u.hostname);
  const uploadId=u.searchParams.get("upload_id");
  if(uploadId&&method==="PUT"){
   const s=uploads.get(uploadId);if(!s)return empty(404);
   if(s.done)return response(objects.get(s.meta.id).meta);
   const range=h.get("content-range")||"";
   if(range==="bytes */"+s.total)return empty(308,s.bytes.length?{Range:"bytes=0-"+(s.bytes.length-1)}:{});
   const m=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(range);
   const b=Buffer.from(init.body||[]);
   if(!m||Number(m[1])!==s.bytes.length||Number(m[2])!==s.bytes.length+b.length-1||Number(m[3])!==s.total)return empty(400);
   s.bytes=Buffer.concat([s.bytes,b]);
   if(s.bytes.length===s.total){s.done=true;return response(putObject(s.meta,s.bytes),201);}
   return empty(308,{Range:"bytes=0-"+(s.bytes.length-1)});
  }
  if(h.get("authorization")!=="Bearer fixture-access")return empty(401);
  if(u.pathname==="/drive/v3/files/generateIds")return response({ids:[createId()]});
  if(u.pathname==="/drive/v3/files"&&method==="GET"){
   const q=u.searchParams.get("q")||"";
   const parent=/'([^']+)' in parents/.exec(q)?.[1];
   const filters=[...q.matchAll(/appProperties has \{ key='([^']+)' and value='([^']+)' \}/g)];
   const result=[...objects.values()].map(x=>x.meta).filter(m=>m.parents.includes(parent)&&!m.trashed&&(!controls.hideAtomicFromList||m.appProperties?.slotVersion!=="2")&&filters.every(f=>m.appProperties?.[f[1]]===f[2]));
   const cutoff=/createdTime <= '([^']+)'/.exec(q)?.[1];
   if(cutoff){const eligible=result.filter(m=>Date.parse(m.createdTime)<=Date.parse(cutoff)),size=Number(u.searchParams.get("pageSize")||100);return response({files:eligible.slice(0,size),...(eligible.length>size?{nextPageToken:"fixture-next"}:{})});}
   return response({files:result});
  }
  if(u.pathname.startsWith("/upload/drive/v3/files")&&u.searchParams.get("uploadType")==="resumable"){
   const m=JSON.parse(init.body);
   if(!m.id||!m.parents?.includes(rootId))return empty(400);
   const uploadId=createId();uploads.set(uploadId,{meta:m,total:Number(h.get("x-upload-content-length")),bytes:Buffer.alloc(0),done:false});
   return empty(200,{Location:"https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id="+uploadId});
  }
  if(u.pathname.startsWith("/upload/drive/v3/files")&&u.searchParams.get("uploadType")==="multipart"){
   const boundary=/boundary=(.+)$/.exec(h.get("content-type")||"")?.[1];
   const parts=String(init.body).split("--"+boundary);
   const parse=p=>p.split("\r\n\r\n").slice(1).join("\r\n\r\n").trim();
   const m=JSON.parse(parse(parts[1])),bytes=Buffer.from(parse(parts[2]));
   const oldId=u.pathname.split("/")[5],old=objects.get(oldId);
   if(method==="PATCH"&&!old)return empty(404);
   const atomic=method==="POST"&&m.appProperties?.slotVersion==="2";
   if(atomic&&controls.beforeAtomicCreate)await controls.beforeAtomicCreate(m);
   if(atomic&&controls.failAtomicBefore){controls.failAtomicBefore=false;throw new Error("Synthetic failure before commit");}
   if(method==="POST"&&m.id&&objects.has(m.id))return empty(409);
   const saved=putObject(old?{...old.meta,...m,id:oldId}:m,bytes);
   if(atomic&&controls.failAtomicAfter){controls.failAtomicAfter=false;throw new Error("Synthetic timeout after commit");}
   return response(saved);
  }
  if(u.pathname.startsWith("/drive/v3/files/")){
   const id=decodeURIComponent(u.pathname.slice("/drive/v3/files/".length));
   if(id===rootId)return response(root);
   const f=objects.get(id);if(!f){if(method==="GET"&&!u.searchParams.has("alt")&&controls.afterMissingMeta)await controls.afterMissingMeta(id);return empty(404);}
   if(method==="DELETE"){const kind=f.meta.appProperties?.abdfKind;if(!["abdf-infra-atomic-probe-v1","abdf-private-note-v1","abdf-private-note-claim-v1"].includes(kind))return empty(403);if(kind==="abdf-private-note-v1"&&controls.failNoteDelete)return empty(503);objects.delete(id);return empty(204);}
   if(method==="PATCH"){const p=JSON.parse(init.body);f.meta={...f.meta,...p};return response(f.meta);}
   if(u.searchParams.get("alt")==="media"){
    const range=h.get("range");if(range){
     const m=/^bytes=(\d+)-(\d*)$/.exec(range);if(!m)return empty(416);
     const a=Number(m[1]),b=m[2]?Math.min(Number(m[2]),f.bytes.length-1):f.bytes.length-1;
     if(a>b)return empty(416);
     return new Response(f.bytes.subarray(a,b+1),{status:206,headers:{"Content-Range":"bytes "+a+"-"+b+"/"+f.bytes.length,"Content-Length":String(b-a+1)}});
    }
    return new Response(f.bytes,{headers:{"Content-Type":f.meta.mimeType,"Content-Length":String(f.bytes.length)}});
   }
   return response(f.meta);
  }
  throw new Error("Unhandled fixture operation "+method+" "+u.pathname);
 };
 return {fetch,root,objects,uploads,controls};
}
export function fixturePedagogyAnchors(mock,ids=[studentId,otherId]){
 return ids.map((id,i)=>({version:2,scopeSha256:sha(JSON.stringify(["abdf-pedagogy-atomic-v2",rootId,id])),legacyDigest:sha(JSON.stringify([...mock.objects.values()].filter(x=>x.meta.appProperties?.studentId===id&&["abdf-goals-v1","abdf-exchange-v1","abdf-history-feedback-v1"].includes(x.meta.appProperties?.abdfKind)).map(x=>[x.meta.appProperties.abdfKind==="abdf-goals-v1"?"goal":"exchange",x.meta.id,x.meta.appProperties.sha256]).sort((a,b)=>a[1].localeCompare(b[1])))),firstSlot:"fixture_pedagogy_anchor_"+String(i+1)}));
}
export function useMockDrive(){
 const mock=createMockDrive();
 Object.assign(process.env,{GOOGLE_DRIVE_CLIENT_ID:"fixture-client",GOOGLE_DRIVE_CLIENT_SECRET:"fixture-secret",GOOGLE_DRIVE_REFRESH_TOKEN:"fixture-refresh",GOOGLE_DRIVE_FOLDER_ID:rootId,APP_SESSION_SECRET:"fixture-only-not-a-real-secret-01234567890123456789",ABDF_PEDAGOGY_ATOMIC_ANCHORS_JSON:JSON.stringify(fixturePedagogyAnchors(mock))});
 globalThis.fetch=mock.fetch;
 return mock;
}
