# ABDF - Netlify migration
Base 1c59e4ef7383752f6ba0dc355a66d8d9c7a574b1. Migration only, one Netlify site, Free plan, no purchases or automatic production releases. Preserve Drive, Neon, Groq, session secret, enrolled identities and independent Gmail send-only grant. Never print secrets or publish production data to a public preview.

Netlify runtime SITE_ID must equal ABDF_NETLIFY_SITE_ID; ABDF_NETLIFY_INGRESS_VERIFIED defaults off. Enable only after a live synthetic ingress test proves the provider overwrites forged single/duplicate x-nf-client-connection-ip values and direct function access cannot bypass the ingress. No X-Forwarded-For fallback. Netlify requires complete enrolled v2 auth state and disallows local credential files. Preserve Vercel compatibility for rollback before any v2 rotation.

1. Authenticate official CLI; inventory account, verify Free plan and available credits. Create/reuse exactly one ABDF site.
2. Full synthetic CI on exact candidate, inspect OpenNext build, independent review. Stage synthetic-only draft on same site. Do not place real credentials or records in public draft.
3. Verify real ingress, cache isolation, secure cookies, origin, after() mail execution, bounded rate limits, audio transfers, report generation and timeouts. Netlify's 6 MB buffered / 20 MB streamed payload limits may require authenticated range/chunk delivery for existing 25 MiB media; preserve supported size.
4. Provision original private Drive, Neon and Groq configuration and unchanged session secret through approved secret mechanism; exact new HTTPS origin, verified account bindings, dedicated TLS DB runtime and Gmail send-only grant. Keep recovery mail disabled until ready. No student mail without authorization.
5. Promote reviewed exact revision only after protected staging. Verify unchanged expediente, real owner reset, login and old session revocation. Owner chooses password privately. No rollback to a build that ignores active v2 state.

References:
https://docs.netlify.com/build/functions/environment-variables/
https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/
https://docs.netlify.com/build/functions/configuration/
https://answers.netlify.com/t/upcoming-change-stripping-exposed-netlify-headers-from-function-and-proxy-requests/52665
https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/how-credits-work/

### Provider-bound enrollment preparation
After verifying the exact site with the authenticated Netlify CLI, the reviewed operator-side bootstrap accepts the explicit one-shot marker `20261209-abdf-auth-v2-netlify`, target `netlify`, the registered ABDF site identifier, and the exact canonical HTTPS origin `https://abdf-learning-lab.netlify.app`. The helper rejects contradictory hosting identities, an unexpected origin, an existing recovery configuration, or enabled recovery mail. No reserved hosting variable is synthesized. The Netlify enrollment requires both original stored credential records in the verified private Drive folder; it cannot fabricate replacement account identities. This preparation does not run database DDL, change credentials, send mail, activate recovery, or publish a deployment. Follow the independent-review and protected-staging gates above before executing the real enrollment.
### Bounded media transport
Netlify responses are capped at 4 MiB per authorized range to remain below the 6 MB buffered limit, including possible base64 overhead. The historical combined MP3 is 24,390,476 bytes; the regression fixture reconstructs that exact size across six requests without changing any stored bytes. Range replies must match the immutable receipt size and upstream byte count, otherwise they fail closed. An oversized GET without a Range header receives 413 rather than a truncated file. Chromium native playback, seeking and actual OpenNext delivery remain explicit staging acceptance gates. Vercel retains its existing streaming behavior.

### Recoverable enrollment preparation
The operator-side enrollment now writes, flushes and rereads the exact private v2 configuration before the atomic database seed. Use an existing private directory outside the repository; on Windows verify its user-only ACL before proceeding. A preexisting file is accepted only if it is the same exact configuration and is a regular single-link file. A failed or ambiguous database operation preserves the prepared file; reconcile the original session key and the database state before any retry. Never install the config based on the file alone: require successful seed verification and the exact same durable session key. No production activation is implied. This does not authorize replacing an unrecoverable session key.
