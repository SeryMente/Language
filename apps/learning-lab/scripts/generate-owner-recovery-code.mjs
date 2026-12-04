// Run directly in the authorized user's interactive terminal, NEVER through
// a remote assistant tool or redirected output. Only the digest is written.
import {randomBytes,createHash} from "node:crypto";
import {writeFileSync} from "node:fs";
import {resolve} from "node:path";
if(!process.stdin.isTTY||!process.stdout.isTTY||process.argv.length!==3){console.error("Run locally and interactively: node generate-owner-recovery-code.mjs <private-digest-output.json>");process.exit(1);}
const output=resolve(process.argv[2]);
const code=randomBytes(32).toString("base64url"),tokenSha256=createHash("sha256").update(code).digest("hex");
writeFileSync(output,JSON.stringify({version:1,tokenSha256,generatedAt:new Date().toISOString()},null,2),{encoding:"utf8",flag:"wx",mode:0o600});
console.log("\nCODIGO PRIVADO DE RECUPERACION — conserva exclusivamente en tu gestor de contraseñas.");
console.log(code);
console.log("La solicitud para el administrador contiene solo SHA-256, nunca el codigo: "+output);
console.log("No compartas el codigo por chat o correo. Cierra esta consola despues de copiarlo. La caducidad de 60 min comienza cuando el administrador emite el permiso.");
