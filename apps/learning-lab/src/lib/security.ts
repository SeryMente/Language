import { randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";
import { cookies } from "next/headers";
import { pilotDriveConfigured, readPilotCredential, writePilotCredential } from "./pilot-drive";
import { activeAuthCredential, persistAuthRotation } from "./auth-ledger";
import {isHostedRuntime} from "./hosting";
const COOKIE = "learning_lab_session";
import { createSessionToken, verifySessionToken, SESSION_TTL, type OwnerCredential } from "./auth-core"; export type { User, OwnerCredential } from "./auth-core"; export { isOwner, isAuthenticatedOwner } from "./auth-core"; const TTL = SESSION_TTL;
const AUTH_FILE = process.env.LEARNING_LAB_AUTH_FILE || join(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "SeryMente", "LearningLab", "auth.json");
export {hashPassword,verifyPassword} from "./password-hash";
import {validPasswordHash} from "./password-hash";
async function readLocalCredential(): Promise<OwnerCredential | null> {
  try {
    const value = JSON.parse(await fs.readFile(AUTH_FILE, "utf8")) as OwnerCredential;
    if (!value.username || !value.passwordHash || !validPasswordHash(value.passwordHash)) throw new Error("Credencial local inválida.");
    return { username: value.username, email: value.email || "", passwordHash: value.passwordHash, forcePasswordChange: Boolean(value.forcePasswordChange) };
  } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
}
export async function getBaseCredential(): Promise<OwnerCredential | null> {
  if (pilotDriveConfigured()) {
    const stored = await readPilotCredential("owner") as OwnerCredential | null;
    if (stored) {
      if (typeof stored.username !== "string" || !stored.username || typeof stored.email !== "string" || typeof stored.forcePasswordChange !== "boolean" || !validPasswordHash(stored.passwordHash)) throw new Error("Credencial docente inválida.");
      return stored;
    }
  }
  if (!isHostedRuntime()) {
    const local = await readLocalCredential();
    if (local) return local;
  }
  const passwordHash = process.env.AUTH_PASSWORD_HASH || "";
  const username = (process.env.AUTH_USERNAME || "").trim().toLowerCase();
  if (!username || !validPasswordHash(passwordHash)) return null;
  return { username, email: (process.env.AUTH_EMAIL || "").toLowerCase(), passwordHash, forcePasswordChange: process.env.AUTH_FORCE_PASSWORD_CHANGE !== "0" };
}
export async function getCredential(): Promise<OwnerCredential|null> { const c=await getBaseCredential();return c?activeAuthCredential("owner",c):null; }
export async function saveCredential(value: OwnerCredential, expected?:OwnerCredential) { if(await persistAuthRotation("owner",await getBaseCredential(),expected,value))return; if (pilotDriveConfigured()) { await writePilotCredential("owner", value); return; } if (isHostedRuntime()) throw new Error("El cambio de contraseña requiere almacenamiento persistente de credenciales.");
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
