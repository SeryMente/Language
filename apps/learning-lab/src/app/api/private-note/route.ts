import {createHmac,timingSafeEqual} from "node:crypto";
import {previewOwner} from "@/lib/pilot-preview";
import {sameOrigin} from "@/lib/pilot-student";
import {createPrivateNote,revealPrivateNote} from "@/lib/pilot-drive";
const headers={"Cache-Control":"private, no-store, max-age=0","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow"};
const respond=(data:unknown,status=200)=>Response.json(data,{status,headers});
function signature(value:string){const key=process.env.APP_SESSION_SECRET||"";if(key.length<32)throw Error("Missing service configuration.");return createHmac("sha256",key).update("abdf:private-note:locator:v1:").update(value).digest("base64url");}
function noteLocator(id:string,expires:number){const value=id+"~"+expires;return value+"~"+signature(value);}
function openLocator(locator:unknown){
 if(typeof locator!=="string"||locator.length>270)return null;
 const [id,exp,mac,...extra]=locator.split("~");
 if(extra.length||!/^[A-Za-z0-9_-]{5,200}$/.test(id)||!/^\d{13}$/.test(exp)||!Number.isSafeInteger(Number(exp))||Number(exp)<=Date.now()||!mac||!/^[-_A-Za-z0-9]{43}$/.test(mac))return null;
 return timingSafeEqual(Buffer.from(mac),Buffer.from(signature(id+"~"+exp)))?id:null;
}
export async function POST(r:Request){
 if(!r.headers.get("origin")||!sameOrigin(r))return respond({error:"Request not authorized."},403);
 if(!r.headers.get("content-type")?.startsWith("application/json"))return respond({error:"Invalid request."},415);
 if(Number(r.headers.get("content-length")||0)>12000)return respond({error:"Message too large."},413);
 let value;try{const raw=await r.text();if(Buffer.byteLength(raw)>12000)return respond({error:"Message too large."},413);value=JSON.parse(raw);}catch{return respond({error:"Invalid request."},400);}
 if(!value||typeof value!=="object")return respond({error:"Invalid request."},400);
 try{
  if(value.action==="create"){
   if(!await previewOwner())return respond({error:"Sign in as the teacher first."},401);
   const note=await createPrivateNote(value.envelope);
   return respond({locator:noteLocator(note.id,note.expires),expires:note.expires},201);
  }
  if(value.action==="reveal"&&typeof value.proof==="string"){
   const id=openLocator(value.locator),note=id?await revealPrivateNote(id,value.proof):null;
   return note?respond(note):respond({error:"This message is unavailable, expired or already opened."},404);
  }
  return respond({error:"Invalid request."},400);
 }catch{return respond({error:"The private message could not be confirmed. Do not assume it was delivered."},503);}
}
