import {createHmac,timingSafeEqual} from "node:crypto";
import {previewOwner} from "./pilot-preview";
import {sameOrigin} from "./pilot-student";
import {createPrivateNote,revealPrivateNote,revokePrivateNote,cleanupPrivateNotes} from "./pilot-drive";
const LIMIT=12000;
const headers={"Cache-Control":"private, no-store, max-age=0","CDN-Cache-Control":"no-store","Vercel-CDN-Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow","X-Frame-Options":"DENY"};
const respond=(data:unknown,status=200)=>Response.json(data,{status,headers});
const validProof=(p:unknown):p is string=>typeof p==="string"&&/^[A-Za-z0-9_-]{43}$/.test(p)&&Buffer.from(p,"base64url").toString("base64url")===p;
function signature(value:string){
 const key=process.env.APP_SESSION_SECRET||"";
 if(key.length<32)throw Error("Missing service configuration.");
 // Preserve the exact original HMAC domain for previously issued links.
 return createHmac("sha256",key).update("abdf:private-note:locator:v1:").update(value).digest("base64url");
}
function noteLocator(id:string,expires:number,proof:string){const v="v2~"+id+"~"+expires;return v+"~"+signature(v+"~"+proof);}
function openLocator(locator:unknown,proof:unknown){
 if(typeof locator!=="string"||locator.length>275||!validProof(proof))return null;
 const parts=locator.split("~"),v2=parts[0]==="v2";
 if(parts.length!==(v2?4:3))return null;
 const [id,exp,mac]=v2?parts.slice(1):parts;
 if(!/^[A-Za-z0-9_-]{5,200}$/.test(id)||!/^\d{13}$/.test(exp)||Number(exp)<=Date.now()||!/^[-_A-Za-z0-9]{43}$/.test(mac))return null;
 const expected=signature(v2?"v2~"+id+"~"+exp+"~"+proof:id+"~"+exp);
 return timingSafeEqual(Buffer.from(mac),Buffer.from(expected))?id:null;
}
function allowedOrigin(r:Request){
 try{const value=r.headers.get("origin");if(!value||!sameOrigin(r)||r.headers.get("sec-fetch-site")==="cross-site")return false;
  const origin=new URL(value);return origin.origin===value&&origin.protocol===new URL(r.url).protocol;
 }catch{return false;}
}
async function boundedBody(r:Request){
 const reader=r.body?.getReader();if(!reader)throw Error("Invalid request.");
 let length=0;const chunks:Uint8Array[]=[];
 try{
  while(true){const {done,value}=await reader.read();if(done)break;
   length+=value.byteLength;if(length>LIMIT){await reader.cancel();throw new RangeError("Payload too large.");}chunks.push(value);}
 }finally{reader.releaseLock();}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
}
export async function deliveryGET(){
 try{return respond({authorized:Boolean(await previewOwner())});}
 catch{return respond({authorized:false},503);}
}
export async function deliveryPOST(r:Request){
 if(!allowedOrigin(r))return respond({error:"Request not authorized."},403);
 if(r.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return respond({error:"Invalid request."},415);
 if(Number(r.headers.get("content-length")||0)>LIMIT)return respond({error:"Delivery too large."},413);
 let value;
 try{value=await boundedBody(r);}catch(e){return respond({error:e instanceof RangeError?"Delivery too large.":"Invalid request."},e instanceof RangeError?413:400);}
 if(!value||typeof value!=="object"||Array.isArray(value))return respond({error:"Invalid request."},400);
 try{
  if(value.action==="create"||value.action==="revoke"||value.action==="cleanup"){
   if(!await previewOwner())return respond({error:"Sign in as the teacher first."},401);
   if(value.action==="create"){
    if(!validProof(value.envelope?.proof))return respond({error:"Invalid delivery."},400);
    const note=await createPrivateNote(value.envelope);
    // No background dependency: cleanup is opportunistic on authenticated use.
    const cleanup=await cleanupPrivateNotes().catch(()=>({deleted:0,retained:0,failed:1,more:true}));
    const legacy=new URL(r.url).pathname==="/api/private-note",v1=note.id+"~"+note.expires; const locator=legacy?v1+"~"+signature(v1):noteLocator(note.id,note.expires,value.envelope.proof); return respond({locator,expires:note.expires,cleanupPending:cleanup.failed>0||cleanup.more},201);
   }
   if(value.action==="cleanup")return respond(await cleanupPrivateNotes());
   const id=openLocator(value.locator,value.proof);
   return id&&await revokePrivateNote(id,value.proof)?respond({revoked:true}):respond({error:"This delivery is unavailable, expired, revoked or already opened."},404);
  }
  if(value.action==="reveal"){
   const id=openLocator(value.locator,value.proof),note=id?await revealPrivateNote(id,value.proof):null;
   return note?respond(note):respond({error:"This delivery is unavailable, expired, revoked or already opened."},404);
  }
  return respond({error:"Invalid request."},400);
 }catch{return respond({error:"The delivery could not be confirmed. If it may have been opened, request a new link."},503);}
}
