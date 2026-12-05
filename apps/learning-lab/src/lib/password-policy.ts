import values from "./common-passwords.json" with {type:"json"};
const common=new Set(values);
const canonical=(v:string)=>v.normalize("NFKC").toLowerCase();
export class PasswordPolicyError extends Error{
 constructor(){super("Elige otra contraseña: esta es demasiado común o fácil de adivinar. Usa una frase única y más larga.");}
}
export function passwordAllowed(value:string,username="",email=""){
 if(value.length<8||value.length>200||/[\u0000-\u001f\u007f]/u.test(value)||!value.trim())return false;
 const p=canonical(value.trim());
 if(common.has(p)||/^(.)\1{7,}$/u.test(p))return false;
 const identities=[username,email,email.split("@")[0],"abdf","language lab"].filter(v=>v.length>=4).map(canonical);
 return !identities.some(v=>p===v||p.replace(/[\d!?.@#_-]{1,8}$/u,"")===v);
}
export function enforcePasswordPolicy(value:string,username="",email=""){
 if(!passwordAllowed(value,username,email))throw new PasswordPolicyError();
}
export const commonPasswordCount=common.size;
