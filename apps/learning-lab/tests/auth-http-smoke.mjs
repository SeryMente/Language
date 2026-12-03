import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const listener = createServer();
await new Promise((resolve, reject) => { listener.once("error", reject); listener.listen(0, "127.0.0.1", resolve); });
const port = listener.address().port;
await new Promise(resolve => listener.close(resolve));
const root = await mkdtemp(join(process.cwd(), ".next", "abdf-auth-smoke-"));
const salt = randomBytes(16).toString("hex");
const temporaryPassword = "Synthetic-temporary-ABDF";
const replacementPassword = "Synthetic-rotated-ABDF-2026";
const env = { ...process.env, VERCEL: "0", LEARNING_LAB_AUTH_FILE: join(root, "auth.json"), APP_SESSION_SECRET: randomBytes(48).toString("hex"), AUTH_USERNAME: "abdf-smoke", AUTH_EMAIL: "abdf-smoke@example.invalid", AUTH_PASSWORD_HASH: "scrypt$" + salt + "$" + scryptSync(temporaryPassword, salt, 64).toString("hex"), AUTH_FORCE_PASSWORD_CHANGE: "1" };
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], { env, stdio: "ignore", windowsHide: true });
const request = (path, method = "GET", body, cookie) => fetch("http://127.0.0.1:" + port + path, { method, headers: { ...(body ? {"Content-Type":"application/json"} : {}), ...(cookie ? {Cookie:cookie} : {}) }, ...(body ? {body:JSON.stringify(body)} : {}), signal: AbortSignal.timeout(5000) });
const cookieOf = response => response.headers.get("set-cookie")?.split(";")[0];
try {
  let ready = false;
  for (let i=0;i<30;i++) {
    try { await request("/"); ready=true; break; } catch { if (server.exitCode !== null) break; await delay(500); }
  }
  assert.ok(ready,"isolated server did not start");
  const login = await request("/api/auth/login", "POST", {username:"abdf-smoke",password:temporaryPassword});
  assert.equal(login.status,200,"temporary login");
  const temporaryCookie = cookieOf(login);
  assert.ok(temporaryCookie,"temporary cookie");
  const protectedResponse = await request("/api/students","GET",undefined,temporaryCookie);
  assert.ok([401,403].includes(protectedResponse.status),"temporary account must not access student records");
  console.log("PASS temporary login cannot access protected student route");
  const changed = await request("/api/auth/change-password","POST",{newPassword:replacementPassword},temporaryCookie);
  assert.equal(changed.status,200,"password rotation");
  const rotatedCookie = cookieOf(changed);
  assert.ok(rotatedCookie,"rotated cookie");
  const stale = await request("/api/auth/me","GET",undefined,temporaryCookie);
  assert.ok([401,403].includes(stale.status),"stale token must be rejected");
  assert.equal((await request("/api/auth/me","GET",undefined,rotatedCookie)).status,200,"rotated token accepted");
  console.log("PASS rotation invalidates previous token and issues a usable token");
  const oldLogin = await request("/api/auth/login","POST",{username:"abdf-smoke",password:temporaryPassword});
  assert.ok([400,401,403].includes(oldLogin.status),"temporary password must not work after rotation");
  assert.equal((await request("/api/auth/login","POST",{username:"abdf-smoke",password:replacementPassword})).status,200,"new password login");
  console.log("PASS old password rejected; new password accepted");
} finally {
  server.kill();
  await new Promise(resolve=>{if(server.exitCode!==null)resolve();else server.once("exit",resolve);});
  await rm(root,{recursive:true,force:true});
}
