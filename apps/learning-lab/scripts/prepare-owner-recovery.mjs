// Explicit administrator-only cloud build. Never emits the recovery code,
// actual credential, session secret, password hash or private root.
import {privateRoot,readPilotCredential,reserveOwnerRecoverySlot} from "../src/lib/pilot-drive.ts";
import {createRecoveryGrant,parseRecoveryGrant,recoveryBound} from "../src/lib/owner-recovery-core.ts";
const report={status:"PENDING",scope:"authorized-cloud-admin",credentialChanged:false,learnerChanged:false,emailSent:false};
try{
 if(process.env.VERCEL!=="1"||process.env.ABDF_OWNER_RECOVERY_ISSUE!=="20261204-owner-recovery-v1"||!/^[a-f0-9]{64}$/.test(process.env.ABDF_OWNER_RECOVERY_DIGEST||""))throw Error("ISSUE_GATE");
 const root=await privateRoot(),secret=process.env.APP_SESSION_SECRET||"",digest=process.env.ABDF_OWNER_RECOVERY_DIGEST;
 // Do not fall back to a guessed identity if a durable owner credential is absent.
 const c=await readPilotCredential("owner");if(!c||typeof c.username!=="string"||typeof c.email!=="string"||typeof c.forcePasswordChange!=="boolean")throw Error("PERSISTED_OWNER_REQUIRED");
 const active=parseRecoveryGrant(process.env.ABDF_OWNER_RECOVERY_JSON);
 if(active&&recoveryBound(active,c,root,secret))throw Error("ACTIVE_GRANT_EXISTS");
 const reserved=await reserveOwnerRecoverySlot();if(reserved.root!==root)throw Error("ROOT_CHANGED");
 const grant=createRecoveryGrant(digest,c,root,reserved.slotId,secret);
 const again=await readPilotCredential("owner");if(!again||!recoveryBound(grant,again,root,secret))throw Error("OWNER_CHANGED");
 // Opaque binding + random-code digest + reserved slot, not a login credential.
 console.log("ABDF_OWNER_RECOVERY_GRANT_BASE64:"+Buffer.from(JSON.stringify(grant)).toString("base64"));
 report.status="PASS_GRANT_RESERVED_NOT_ACTIVATED";report.expiresAt=grant.expiresAt;
}catch(e){report.status="BLOCKED_OR_FAILED";report.reason=/^[A-Z0-9_]{4,60}$/.test(e?.message||"")?e.message:"ISSUE_NOT_CONFIRMED";process.exitCode=1;}
console.log("ABDF_OWNER_RECOVERY_REPORT:"+JSON.stringify(report));
