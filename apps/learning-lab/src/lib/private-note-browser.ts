// Browser-only encryption: the decryption key is never sent to the service.
export function encodeBytes(bytes:Uint8Array):string{return btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");}
export function decodeBytes(s:string):Uint8Array<ArrayBuffer>{if(!/^[A-Za-z0-9_-]+$/.test(s))throw Error("Invalid link");const b=Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));if(encodeBytes(b)!==s)throw Error("Invalid link");return b;}
const encoder=new TextEncoder();
async function derive(raw:Uint8Array<ArrayBuffer>){
 if(raw.length!==32)throw Error("Invalid link");
 const domain=encoder.encode("ABDF private note reveal v1"),data=new Uint8Array(domain.length+raw.length);data.set(domain);data.set(raw,domain.length);
 const digest=await crypto.subtle.digest("SHA-256",data);
 return {key:await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt","decrypt"]),proof:encodeBytes(new Uint8Array(digest))};
}
export async function encryptNote(message:string){
 const raw=crypto.getRandomValues(new Uint8Array(32)),iv=crypto.getRandomValues(new Uint8Array(12)),text=encoder.encode(message);
 if(!text.length||text.length>8176)throw Error("Message must be between 1 and 8176 bytes.");
 const {key,proof}=await derive(raw);
 const data=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,text);
 return {fragmentKey:encodeBytes(raw),envelope:{nonce:encodeBytes(iv),body:encodeBytes(new Uint8Array(data)),proof}};
}
export async function revealProof(fragmentKey:string){return (await derive(decodeBytes(fragmentKey))).proof;}
export async function decryptNote(fragmentKey:string,note:{nonce:string;body:string}){
 const {key}=await derive(decodeBytes(fragmentKey)),iv=decodeBytes(note.nonce),data=decodeBytes(note.body);
 if(iv.length!==12||data.length<17||data.length>8192)throw Error("Invalid message.");
 return new TextDecoder("utf-8",{fatal:true}).decode(await crypto.subtle.decrypt({name:"AES-GCM",iv},key,data));
}

// Both legacy and current URL formats are accepted. The full key stays in the browser.
export function parseDeliveryFragment(fragment:string){
 const parts=fragment.replace(/^#/,"").split(".");
 if(parts.length!==2||!/^(?:v2~)?[A-Za-z0-9_-]{5,200}~[0-9]{13}~[A-Za-z0-9_-]{43}$/.test(parts[0])||!/^[A-Za-z0-9_-]{43}$/.test(parts[1])||decodeBytes(parts[1]).length!==32)throw Error("Invalid delivery link.");
 return {locator:parts[0],key:parts[1]};
}
export function parseDeliveryUrl(value:string,origin:string){
 const u=new URL(value.trim());
 if(u.origin!==origin||!["/entrega","/mensaje"].includes(u.pathname)||u.search||u.username||u.password)throw Error("Use a valid ABDF delivery link.");
 return parseDeliveryFragment(u.hash);
}
