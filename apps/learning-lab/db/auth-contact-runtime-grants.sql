-- Requires the existing dedicated runtime role; no INSERT, DELETE, DDL or baseline privileges.
BEGIN;
GRANT UPDATE (contact_email,contact_tag,contact_pending_email,contact_pending_old_digest,contact_pending_new_digest,contact_pending_expires,contact_pending_active_tag) ON abdf_auth_v2.credential TO :"runtime_role";
COMMIT;
