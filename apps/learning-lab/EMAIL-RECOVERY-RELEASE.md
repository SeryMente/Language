# LAN-105 · Access and email recovery candidate

Operator literals:
- “Catorce caracteres es mucho. Haz que permita contraseñas más cortas, empezando a partir de ocho caracteres.”
- “No quiero que sea un generador privado, quiero que sea una función este formal y bien construida, la de la recuperación de la contraseña.con un flujo tradicional, o sea, mandar verificación al correo electrónico, etcétera.”

Scope: both existing roles, existing accounts and data preserved. PR 16, SHA 7d3a5735380b1e707762c556993748c9a999e473, run 47444771561: 17 HTTP synthetic scenarios passed, including rejection of seven and acceptance of eight characters in both roles. PR 15 manual code mechanism is excluded by the operator.

## Recovery candidate and release gates

- User-initiated request, generic response, fixed registered address, Gmail send-only adapter, 256-bit token, 15-minute expiry, hashed token, one-use atomic credential rotation, new login required.
- Recovery is disabled by default. Never enable or promote without independent security review of the exact revision. This includes the journal's bounded capacity, latency, availability and deliberate exhaustion risks; origin rate limiting at the edge; reviewed compromised-password and login anti-abuse controls; no old deployment may read/write credentials outside the journal. Eight-character single-factor policy does not meet NIST SP 800-63B-4's 15-character minimum.
- No production project access from the available Vercel connector (404 for known project and deployment). RDC quota exhausted. No real email, password change, new provider charge, or production deployment.
- Use a separately authorized Gmail OAuth send-only grant, stored as server-only sensitive config, not chat or connector credentials: ABDF_RECOVERY_MAIL_CLIENT_ID, ABDF_RECOVERY_MAIL_CLIENT_SECRET, ABDF_RECOVERY_MAIL_REFRESH_TOKEN, ABDF_RECOVERY_MAIL_FROM. Verify mailbox ownership and consent for actual account bindings. Do not send a test to Walter.
- In an isolated, reviewed infrastructure preflight, reserve an unused private Drive slot and derive binding tags using scripts/prepare-email-recovery-anchor.mjs. Explicit gate ABDF_RECOVERY_BOOTSTRAP_ONESHOT=20261204-abdf-email-v1; ABDF_RECOVERY_BOOTSTRAP_BINDINGS_JSON contains exactly two verified bindings {key, username, email}, owner and student-<existing UUID>. No existing account secrets are emitted. Remove temporary bootstrap variables. Use derived anchor in ABDF_EMAIL_RECOVERY_CONFIG_JSON (version, firstSlot, origin, accounts with baselineTag). Do not change its contents/order after activation without a designed migration.
- Validate old versions excluded, durable rate limits, storage behavior, no exposure of tokens, authorized synthetic test accounts with real transactional delivery, expiry, old-session revocation, concurrent writes and failure recovery. Do not activate ABDF_RECOVERY_MAIL_ENABLED=1 before these gates. The finite Drive journal requires a reviewed maintenance/compaction strategy before production. Do not roll back to a version ignoring the credential journal after first rotation.
- Stage the reviewed production build without domain promotion, verify exact revision and current D02 anchor, confirm both roles, then promote and reverify. Keep existing domain. No changes to learning evidence, email sequence or marketing authorization.

## State

First recovery CI (47445451698): lint, TypeScript, unit tests passed; production build failed at /recuperar due to searchParams outside Suspense. Corrected in 79177592b5aefaebf5d84e005e091cded884b647, new CI required. No claim of end-to-end certification until observed. CDD/OCP local persistence and reread pending RDC. This product receipt is not a second canonical OCP. End condition: real production verification, not a draft PR or test run.
