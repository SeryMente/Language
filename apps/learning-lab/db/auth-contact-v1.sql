-- Optional, additive migration on the explicitly approved ABDF auth database only.
-- Does not rewrite account bindings, existing credentials, or reset tokens.
BEGIN;
ALTER TABLE abdf_auth_v2.credential
 ADD COLUMN IF NOT EXISTS contact_email text,
 ADD COLUMN IF NOT EXISTS contact_tag text,
 ADD COLUMN IF NOT EXISTS contact_pending_email text,
 ADD COLUMN IF NOT EXISTS contact_pending_old_digest text,
 ADD COLUMN IF NOT EXISTS contact_pending_new_digest text,
 ADD COLUMN IF NOT EXISTS contact_pending_expires timestamptz,
 ADD COLUMN IF NOT EXISTS contact_pending_active_tag text;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='abdf_auth_v2.credential'::regclass AND conname='contact_binding_v1') THEN
  ALTER TABLE abdf_auth_v2.credential ADD CONSTRAINT contact_binding_v1 CHECK(
   (contact_email IS NULL)=(contact_tag IS NULL)
   AND (contact_email IS NULL OR (length(contact_email) BETWEEN 3 AND 254 AND contact_email=lower(contact_email) AND contact_tag ~ '^[a-f0-9]{64}$'))
   AND ((contact_pending_email IS NULL AND contact_pending_old_digest IS NULL AND contact_pending_new_digest IS NULL AND contact_pending_expires IS NULL AND contact_pending_active_tag IS NULL)
    OR (contact_pending_email IS NOT NULL AND length(contact_pending_email) BETWEEN 3 AND 254 AND contact_pending_email=lower(contact_pending_email)
      AND contact_pending_old_digest IS NOT NULL AND contact_pending_old_digest ~ '^[a-f0-9]{64}$'
      AND contact_pending_new_digest IS NOT NULL AND contact_pending_new_digest ~ '^[a-f0-9]{64}$'
      AND contact_pending_expires IS NOT NULL AND contact_pending_active_tag IS NOT NULL AND contact_pending_active_tag ~ '^[a-f0-9]{64}$')));
 END IF;
END; $$;
CREATE UNIQUE INDEX IF NOT EXISTS credential_contact_unique_v1 ON abdf_auth_v2.credential(scope_tag,contact_email) WHERE contact_email IS NOT NULL;
COMMIT;
