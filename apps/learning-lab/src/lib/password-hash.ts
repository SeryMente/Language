import {randomBytes,scrypt,timingSafeEqual} from "node:crypto";
// Legacy scrypt is read-only. New user-selected passwords use the OWASP 32 MiB profile.
const legacy={N:16384,r:8,p:1,maxmem:64*1024*1024};
const current={N:32768,r:8,p:3,maxmem:64*1024*1024};
const pattern=/^(scrypt|scrypt2)\$[0-9a-f]{32}\$[0-9a-f]{128}$/i;
export function validPasswordHash(value:unknown):value is string{
 return typeof value==="string"&&pattern.test(value)&&["scrypt","scrypt2"].includes(value.split("$")[0]);
}
export function validNewPasswordHash(value:unknown):value is string{
 return typeof value==="string"&&/^scrypt2\$[0-9a-f]{32}\$[0-9a-f]{128}$/.test(value);
}
function derive(password:string,salt:string,profile:typeof current){
 return new Promise<Buffer>((resolve,reject)=>scrypt(password,salt,64,profile,(e,key)=>e?reject(e):resolve(key)));
}
export async function hashPassword(password:string){
 if(password.length<1||password.length>200)throw Error("Invalid password length");
 const salt=randomBytes(16).toString("hex"),key=await derive(password,salt,current);
 return "scrypt2$"+salt+"$"+key.toString("hex");
}
export async function verifyPassword(password:string,encoded:string){
 if(password.length>200||!validPasswordHash(encoded))return false;
 const [version,salt,hex]=encoded.split("$"),expected=Buffer.from(hex,"hex"),actual=await derive(password,salt,version==="scrypt2"?current:legacy);
 return expected.length===actual.length&&timingSafeEqual(expected,actual);
}
