import { createHmac, randomBytes, scrypt as callback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { readStore } from "./storage";
const scrypt = promisify(callback);
const COOKIE = "learning_lab_session";
const TTL = 43200;
export type User = { username: string; role: "owner"; exp: number; forcePasswordChange: boolean };
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = await scrypt(password, salt, 64) as Buffer;
  return "scrypt$" + salt + "$" + derived.toString("hex");
}
export async function verifyPassword(password: string, encoded: string) {
  const parts = encoded.split("$"); if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const expected = Buffer.from(parts[2], "hex");
  const actual = await scrypt(password, parts[1], expected.length) as Buffer;
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
export async function getCredential() {
  const envCredential = {
    username: (process.env.AUTH_USERNAME || "walter").toLowerCase(),
    passwordHash: process.env.AUTH_PASSWORD_HASH || "",
    forcePasswordChange: process.env.AUTH_FORCE_PASSWORD_CHANGE !== "0",
  };
  if (process.env.GOOGLE_DRIVE_CLIENT_ID && process.env.GOOGLE_DRIVE_CLIENT_SECRET && process.env.GOOGLE_DRIVE_REFRESH_TOKEN) {
    try { const store = await readStore(); if (store.auth) return store.auth; } catch { /* Bootstrap falls back to env until Drive is verified. */ }
  }
  return envCredential.passwordHash ? envCredential : null;
}
export function signToken(user: Omit<User, "exp">) {
  const secret = process.env.APP_SESSION_SECRET || ""; if (secret.length < 32) throw new Error("APP_SESSION_SECRET debe tener al menos 32 caracteres");
  const payload = Buffer.from(JSON.stringify({ ...user, exp: Math.floor(Date.now() / 1000) + TTL })).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return payload + "." + signature;
}
export function verifyToken(token: string): User | null {
  try {
    const secret = process.env.APP_SESSION_SECRET || ""; if (secret.length < 32) return null;
    const parts = token.split("."); if (parts.length !== 2) return null;
    const expected = createHmac("sha256", secret).update(parts[0]).digest(); const actual = Buffer.from(parts[1], "base64url");
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
    const user = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as User;
    return user.exp > Math.floor(Date.now() / 1000) && user.role === "owner" ? user : null;
  } catch { return null; }
}
export async function currentUser() {
  const jar = await cookies(); const token = jar.get(COOKIE)?.value; return token ? verifyToken(token) : null;
}
export const cookieName = () => COOKIE;
export const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: TTL };
export const isOwner = (user: User | null): user is User => Boolean(user && user.role === "owner");
