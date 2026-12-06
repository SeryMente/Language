# ABDF · Verified contact change (candidate)

Scope: M-15. Reuses the existing scoped PostgreSQL auth ledger and send-only mail grant. No new provider or service. Disabled unless ABDF_CONTACT_CHANGE_ENABLED=1 and the existing verified auth/mail configuration is present.

## Release gates
1. Exact current production revision and approved dedicated database; existing credential baselines and account mappings stay immutable.
2. Review and apply the additive db/auth-contact-v1.sql and db/auth-contact-runtime-grants.sql with the existing dedicated runtime role. Never execute them against another project or unapproved database.
3. Independent acceptance: current password, current session and both old/new mailbox proofs; exact origin, rate budgets, single use, expiry, aliases, cross-role isolation, read-back and revocation. No actual learner mail or credential change during synthetic validation.
4. The canonical username is unchanged (even if it is an email-shaped username). The verified recovery address and its separate login alias change atomically. Previous independent email alias ceases to work. All old sessions and reset tokens are invalidated by rehashing the same freshly verified password.
5. Feature flag only gates new changes, not effective contact reads. Old code unaware of changed addresses must **not** be restored with recovery enabled after any successful contact change. Disable mail issuance first and preserve the DB migration and new reader; reconcile verified bindings before rollback. No overwrite of the original config or baseline.
6. No production enablement or real email until explicit operator authorization. Old mailbox unavailable requires a separate independently authorized recovery process; no bypass.

Tests run on isolated fixture DB and synthetic mailbox; no claims of live provider delivery.
