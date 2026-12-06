import { createHmac, timingSafeEqual } from "node:crypto";
export type StudentCredential = {
  role: "student"; username: string; studentId: string; passwordHash: string; forcePasswordChange: boolean; email?:string;
};
export type StudentSession = {
  role: "student"; username: string; studentId: string; exp: number; forcePasswordChange: boolean; credentialTag: string;
};
const TTL = 43200;
const equal = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x,y);
};
const tag = (c: StudentCredential, secret: string) => createHmac("sha256",secret)
  .update("abdf:student:credential:v1:").update(JSON.stringify([c.username,c.studentId,c.passwordHash,c.forcePasswordChange])).digest("base64url");
const sig = (payload:string, secret:string) => createHmac("sha256",secret).update("abdf:student:session:v1:").update(payload).digest("base64url");
const validCredential = (c:StudentCredential) => c.role === "student" && Boolean(c.username.trim() && c.studentId.trim() && c.passwordHash) && typeof c.forcePasswordChange === "boolean";
export function createStudentSession(c:StudentCredential, secret:string, now = Math.floor(Date.now()/1000)):string {
  if(secret.length<32 || !validCredential(c) || !Number.isSafeInteger(now)) throw new Error("Credencial estudiantil o configuración inválida");
  const session:StudentSession = { role:"student",username:c.username,studentId:c.studentId,exp:now+TTL,forcePasswordChange:c.forcePasswordChange,credentialTag:tag(c,secret) };
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return payload+"."+sig(payload,secret);
}
export function verifyStudentSession(token:string,c:StudentCredential,secret:string,now=Math.floor(Date.now()/1000)):StudentSession|null {
  try {
    if(secret.length<32 || !validCredential(c) || token.length>4096 || !Number.isSafeInteger(now))return null;
    const p=token.split(".");
    if(p.length!==2 || !equal(p[1],sig(p[0],secret)))return null;
    const u=JSON.parse(Buffer.from(p[0],"base64url").toString("utf8")) as StudentSession;
    if(u.role!=="student" || u.username!==c.username || u.studentId!==c.studentId || u.forcePasswordChange!==c.forcePasswordChange ||
      !Number.isSafeInteger(u.exp) || u.exp<=now || typeof u.credentialTag!=="string" || !equal(u.credentialTag,tag(c,secret)))return null;
    return u;
  }catch{return null;}
}
export function studentMayAccess(session:StudentSession|null, resourceStudentId:string):boolean {
  return Boolean(session && session.role==="student" && !session.forcePasswordChange && session.studentId===resourceStudentId);
}
export function studentSessionMatchesCredential(user:StudentSession,credential:StudentCredential,secret:string,now=Math.floor(Date.now()/1000)):boolean{
 return secret.length>=32&&user.role==="student"&&user.username===credential.username&&user.studentId===credential.studentId&&user.forcePasswordChange===credential.forcePasswordChange&&Number.isSafeInteger(user.exp)&&user.exp>now&&typeof user.credentialTag==="string"&&equal(user.credentialTag,tag(credential,secret));
}
