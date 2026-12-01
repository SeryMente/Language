import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { emptyStore, type Store } from "./domain";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const FOLDER = "application/vnd.google-apps.folder";
const DATA_FILE = "learning-lab-store.json";
function env(key: string) { const value = process.env[key]; if (!value) throw new Error("Falta secreto " + key); return value; }
export function driveConfigured() {
  return Boolean(process.env.GOOGLE_DRIVE_CLIENT_ID && process.env.GOOGLE_DRIVE_CLIENT_SECRET && process.env.GOOGLE_DRIVE_REFRESH_TOKEN);
}
async function token() {
  const body = new URLSearchParams({ client_id: env("GOOGLE_DRIVE_CLIENT_ID"), client_secret: env("GOOGLE_DRIVE_CLIENT_SECRET"), refresh_token: env("GOOGLE_DRIVE_REFRESH_TOKEN"), grant_type: "refresh_token" });
  const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body, cache: "no-store" });
  if (!res.ok) throw new Error("Google OAuth rechazó la renovación (" + res.status + ")");
  const data = await res.json() as { access_token?: string };
  if (!data.access_token) throw new Error("Google OAuth no devolvió access_token");
  return data.access_token;
}
async function drive(url: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers); headers.set("Authorization", "Bearer " + await token());
  const res = await fetch(url, { ...init, headers, cache: "no-store" });
  if (!res.ok) throw new Error("Google Drive API " + res.status + ": " + (await res.text().catch(() => "")).slice(0, 220));
  return res;
}
type DriveFile = { id: string; name: string; mimeType: string; size?: string; parents?: string[] };
async function search(q: string): Promise<DriveFile[]> {
  const res = await drive(API + "/files?q=" + encodeURIComponent(q) + "&pageSize=100&fields=files(id,name,mimeType,size,parents)");
  return ((await res.json()) as { files?: DriveFile[] }).files ?? [];
}
async function ensureFolder(name: string, parentId: string | null): Promise<DriveFile> {
  const parent = parentId ? "'" + parentId + "' in parents" : "'root' in parents";
  const escaped = name.replace(/'/g, "\\'");
  const found = (await search(parent + " and name='" + escaped + "' and mimeType='" + FOLDER + "' and trashed=false"))[0];
  if (found) return found;
  const metadata: Record<string, unknown> = { name, mimeType: FOLDER }; if (parentId) metadata.parents = [parentId];
  const res = await drive(API + "/files?fields=id,name,mimeType,parents", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(metadata) });
  return await res.json() as DriveFile;
}
export async function folders() {
  if (!driveConfigured()) throw new Error("Google Drive no está conectado");
  let root: DriveFile;
  if (process.env.GOOGLE_DRIVE_FOLDER_ID) {
    const res = await drive(API + "/files/" + encodeURIComponent(process.env.GOOGLE_DRIVE_FOLDER_ID) + "?fields=id,name,mimeType");
    root = await res.json() as DriveFile;
    if (root.mimeType !== FOLDER) throw new Error("GOOGLE_DRIVE_FOLDER_ID no es una carpeta");
  } else root = await ensureFolder("Learning Lab", null);
  const [data, audio, reports] = await Promise.all([ensureFolder("data", root.id), ensureFolder("audio", root.id), ensureFolder("reports", root.id)]);
  return { root, data, audio, reports };
}
async function findNamed(name: string, parent: string) {
  const escaped = name.replace(/'/g, "\\'");
  return (await search("'" + parent + "' in parents and name='" + escaped + "' and trashed=false"))[0] ?? null;
}
async function writeJson(name: string, parent: string, value: unknown, id?: string) {
  const boundary = "ll" + randomUUID().replace(/-/g, "");
  const metadata: Record<string, unknown> = { name, mimeType: "application/json" }; if (!id) metadata.parents = [parent];
  const body = "--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + JSON.stringify(metadata) +
    "\r\n--" + boundary + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + JSON.stringify(value, null, 2) + "\r\n--" + boundary + "--";
  const url = id ? UPLOAD + "/files/" + encodeURIComponent(id) + "?uploadType=multipart&fields=id,name" : UPLOAD + "/files?uploadType=multipart&fields=id,name";
  await drive(url, { method: id ? "PATCH" : "POST", headers: { "Content-Type": "multipart/related; boundary=" + boundary }, body });
}
export async function readStore(): Promise<Store> {
  const f = await folders(); const file = await findNamed(DATA_FILE, f.data.id); if (!file) return emptyStore();
  const res = await drive(API + "/files/" + encodeURIComponent(file.id) + "?alt=media");
  const value = await res.json() as Store;
  if (value.version !== 1 || !Array.isArray(value.students) || !Array.isArray(value.sessions) || !Array.isArray(value.analyses)) throw new Error("Esquema desconocido en el archivo de Drive");
  return value;
}
export async function writeStore(value: Store) {
  const f = await folders(); const existing = await findNamed(DATA_FILE, f.data.id);
  value.updatedAt = new Date().toISOString(); await writeJson(DATA_FILE, f.data.id, value, existing?.id);
}
export async function createUpload(name: string, mimeType: string, size: number) {
  const f = await folders();
  const res = await drive(UPLOAD + "/files?uploadType=resumable&fields=id,name,mimeType,size,parents", {
    method: "POST", headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": mimeType, "X-Upload-Content-Length": String(size) },
    body: JSON.stringify({ name, mimeType, parents: [f.audio.id] }),
  });
  const location = res.headers.get("Location"); if (!location) throw new Error("Drive no devolvió URL reanudable");
  return { location, audioFolderId: f.audio.id };
}
export function signUpload(location: string, total: number, mimeType: string) {
  const secret = env("APP_SESSION_SECRET");
  const payload = Buffer.from(JSON.stringify({ location, total, mimeType, exp: Date.now() + 30 * 60 * 1000 })).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return payload + "." + signature;
}
export function verifyUpload(value: string) {
  const parts = value.split("."); if (parts.length !== 2) throw new Error("Token de carga inválido");
  const expected = createHmac("sha256", env("APP_SESSION_SECRET")).update(parts[0]).digest();
  const actual = Buffer.from(parts[1], "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(expected, actual)) throw new Error("Firma de carga inválida");
  const data = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as { location: string; total: number; mimeType: string; exp: number };
  if (data.exp < Date.now() || !data.location.startsWith("https://www.googleapis.com/upload/drive/")) throw new Error("La sesión de carga expiró o no es válida");
  return data;
}
export async function sendUploadPart(location: string, bytes: Buffer, start: number, total: number, mimeType: string) {
  const res = await fetch(location, { method: "PUT", headers: { "Content-Length": String(bytes.length), "Content-Range": "bytes " + start + "-" + (start + bytes.length - 1) + "/" + total, "Content-Type": mimeType }, body: new Uint8Array(bytes), cache: "no-store" });
  if (res.status === 308) return { done: false as const };
  if (!res.ok) throw new Error("Drive rechazó el bloque (" + res.status + "): " + (await res.text()).slice(0, 180));
  return { done: true as const, file: await res.json() as DriveFile };
}
export async function fileMeta(id: string): Promise<DriveFile> {
  const res = await drive(API + "/files/" + encodeURIComponent(id) + "?fields=id,name,mimeType,size,parents"); return await res.json() as DriveFile;
}
export async function download(id: string) {
  const res = await drive(API + "/files/" + encodeURIComponent(id) + "?alt=media"); return Buffer.from(await res.arrayBuffer());
}
export async function testDrive() {
  const f = await folders(); const name = "probe-" + randomUUID() + ".json"; const value = { name, at: new Date().toISOString() };
  await writeJson(name, f.data.id, value);
  const file = await findNamed(name, f.data.id); if (!file) throw new Error("No se pudo leer de vuelta el archivo de prueba");
  const res = await drive(API + "/files/" + encodeURIComponent(file.id) + "?alt=media"); const read = await res.json() as typeof value;
  if (read.name !== name) throw new Error("El read-back de Drive no coincide");
  await drive(API + "/files/" + encodeURIComponent(file.id), { method: "DELETE" });
  return { folder: f.root.name, writeReadDelete: true };
}
export const newId = () => randomUUID();
