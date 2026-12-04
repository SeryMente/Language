import { randomBytes, scrypt as callback, timingSafeEqual } from "node:crypto";
import { promises as fs } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { pilotDriveConfigured, readPilotCredential, writePilotCredential } from "./pilot-drive";
import { activeAuthCredential, persistAuthRotation } from "./auth-ledger";
const scrypt = promisify(callback);
const COOKIE = "learning_lab_session";
import { createSessionToken, verifySessionToken, SESSION_TTL, type OwnerCredential } from "./auth-core"; export type { User, OwnerCredential } from "./auth-core"; export { isOwner, isAuthenticatedOwner } from "./auth-core"; const TTL = SESSION_TTL;
const AUTH_FILE = process.env.LEARNING_LAB_AUTH_FILE || join(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "SeryMente", "LearningLab", "auth.json");
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = await scrypt(password, salt, 64) as Buffer;
  return "scrypt$" + salt + "$" + derived.toString("hex");
}
export async function verifyPassword(password: string, encoded: string) {
  const parts = encoded.split("$"); if (parts.length !== 3 || parts[0] !== "scrypt" || !/^[0-9a-f]{32}$/i.test(parts[1]) || !/^[0-9a-f]{128}$/i.test(parts[2])) return false;
  const expected = Buffer.from(parts[2], "hex");
  const actual = await scrypt(password, parts[1], expected.length) as Buffer;
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
async function readLocalCredential(): Promise<OwnerCredential | null> {
  try {
    const value = JSON.parse(await fs.readFile(AUTH_FILE, "utf8")) as OwnerCredential;
    if (!value.username || !value.passwordHash || !/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/i.test(value.passwordHash)) throw new Error("Credencial local inválida.");
    return { username: value.username, email: value.email || "", passwordHash: value.passwordHash, forcePasswordChange: Boolean(value.forcePasswordChange) };
  } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
}
export async function getBaseCredential(): Promise<OwnerCredential | null> {
  if (pilotDriveConfigured()) {
    const stored = await readPilotCredential("owner") as OwnerCredential | null;
    if (stored) {
      if (typeof stored.username !== "string" || !stored.username || typeof stored.email !== "string" || typeof stored.forcePasswordChange !== "boolean" || !/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/i.test(stored.passwordHash)) throw new Error("Credencial docente inválida.");
      return stored;
    }
  }
  if (process.env.VERCEL !== "1") {
    const local = await readLocalCredential();
    if (local) return local;
  }
  const passwordHash = process.env.AUTH_PASSWORD_HASH || "";
  const username = (process.env.AUTH_USERNAME || "").trim().toLowerCase();
  if (!username || !/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/i.test(passwordHash)) return null;
  return { username, email: (process.env.AUTH_EMAIL || "").toLowerCase(), passwordHash, forcePasswordChange: process.env.AUTH_FORCE_PASSWORD_CHANGE !== "0" };
}
export async function getCredential(): Promise<OwnerCredential|null> { const c=await getBaseCredential();return c?activeAuthCredential("owner",c):null; }
export async function saveCredential(value: OwnerCredential, expected?:OwnerCredential) { if(await persistAuthRotation("owner",await getBaseCredential(),expected,value))return; if (pilotDriveConfigured()) { await writePilotCredential("owner", value); return; } if (process.env.VERCEL === "1") throw new Error("El cambio de contraseña requiere almacenamiento persistente de credenciales.");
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
export function signToken(credential: OwnerCredential) {
  return createSessionToken(credential, process.env.APP_SESSION_SECRET || "");
}
export async function currentUser() {
  try {
    const token = (await cookies()).get(COOKIE)?.value;
    if (!token) return null;
    const credential = await getCredential();
    return credential ? verifySessionToken(token, credential, process.env.APP_SESSION_SECRET || "") : null;
  } catch { return null; }
}
export const cookieName = () => COOKIE;
export const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: TTL };
