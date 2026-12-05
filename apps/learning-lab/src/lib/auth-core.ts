import { createHmac, timingSafeEqual } from "node:crypto";

export type OwnerCredential = { username: string; email: string; passwordHash: string; forcePasswordChange: boolean };
export type User = { username: string; role: "owner"; exp: number; forcePasswordChange: boolean; credentialTag: string };
export const SESSION_TTL = 43200;
function equal(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
function tag(credential: OwnerCredential, secret: string) {
  return createHmac("sha256", secret).update("learning-lab:credential:v1:").update(JSON.stringify([credential.username.toLowerCase(), credential.passwordHash, credential.forcePasswordChange])).digest("base64url");
}
export function createSessionToken(credential: OwnerCredential, secret: string, now = Math.floor(Date.now() / 1000)) {
  if (secret.length < 32) throw new Error("APP_SESSION_SECRET debe tener al menos 32 caracteres");
  const user: User = { username: credential.username, role: "owner", exp: now + SESSION_TTL, forcePasswordChange: credential.forcePasswordChange, credentialTag: tag(credential, secret) };
  const payload = Buffer.from(JSON.stringify(user)).toString("base64url");
  return payload + "." + createHmac("sha256", secret).update(payload).digest("base64url");
}
export function verifySessionToken(token: string, credential: OwnerCredential, secret: string, now = Math.floor(Date.now() / 1000)): User | null {
  try {
    if (secret.length < 32 || token.length > 4096) return null;
    const parts = token.split(".");
    if (parts.length !== 2 || !equal(parts[1], createHmac("sha256", secret).update(parts[0]).digest("base64url"))) return null;
    const user = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as User;
    if (user.role !== "owner" || user.username !== credential.username || user.forcePasswordChange !== credential.forcePasswordChange || !Number.isSafeInteger(user.exp) || user.exp <= now || typeof user.credentialTag !== "string" || !equal(user.credentialTag, tag(credential, secret))) return null;
    return user;
  } catch { return null; }
}
export const isAuthenticatedOwner = (user: User | null): user is User => Boolean(user && user.role === "owner");
export const isOwner = (user: User | null): user is User => isAuthenticatedOwner(user) && user.forcePasswordChange === false;

export function ownerSessionMatchesCredential(user:User,credential:OwnerCredential,secret:string,now=Math.floor(Date.now()/1000)):boolean{
 return secret.length>=32&&user.role==="owner"&&user.username===credential.username&&user.forcePasswordChange===credential.forcePasswordChange&&Number.isSafeInteger(user.exp)&&user.exp>now&&typeof user.credentialTag==="string"&&equal(user.credentialTag,tag(credential,secret));
}
