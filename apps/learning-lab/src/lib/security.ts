import { createHmac, randomBytes, scrypt as callback, timingSafeEqual } from "node:crypto";
import { promises as fs } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { promisify } from "node:util";
import { cookies } from "next/headers";
const scrypt = promisify(callback);
const COOKIE = "learning_lab_session";
const TTL = 43200;
const AUTH_FILE = process.env.LEARNING_LAB_AUTH_FILE || join(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "SeryMente", "LearningLab", "auth.json");
export type User = { username: string; role: "owner"; exp: number; forcePasswordChange: boolean };
export type OwnerCredential = { username: string; email: string; passwordHash: string; forcePasswordChange: boolean };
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
async function readLocalCredential(): Promise<OwnerCredential | null> {
  try {
    const value = JSON.parse(await fs.readFile(AUTH_FILE, "utf8")) as OwnerCredential;
    if (!value.username || !value.passwordHash || !value.passwordHash.startsWith("scrypt$")) return null;
    return { username: value.username, email: value.email || "", passwordHash: value.passwordHash, forcePasswordChange: Boolean(value.forcePasswordChange) };
  } catch { return null; }
}
export async function getCredential(): Promise<OwnerCredential | null> {
  const local = await readLocalCredential();
  if (local) return local;
  const passwordHash = process.env.AUTH_PASSWORD_HASH || "";
  if (!passwordHash) return null;
  return {
    username: (process.env.AUTH_USERNAME || "walter").toLowerCase(),
    email: (process.env.AUTH_EMAIL || "").toLowerCase(),
    passwordHash,
    forcePasswordChange: process.env.AUTH_FORCE_PASSWORD_CHANGE !== "0",
  };
}
export async function saveCredential(value: OwnerCredential) {
  const folder = dirname(AUTH_FILE);
  await fs.mkdir(folder, { recursive: true });
  const temporary = AUTH_FILE + "." + randomBytes(8).toString("hex") + ".tmp";
  await fs.writeFile(temporary, JSON.stringify(value, null, 2), { encoding: "utf8", mode: 0o600 });
  try { await fs.chmod(temporary, 0o600); } catch { /* Windows ACLs govern access. */ }
  await fs.rename(temporary, AUTH_FILE);
  process.env.AUTH_USERNAME = value.username;
  process.env.AUTH_EMAIL = value.email;
  process.env.AUTH_PASSWORD_HASH = value.passwordHash;
  process.env.AUTH_FORCE_PASSWORD_CHANGE = value.forcePasswordChange ? "1" : "0";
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