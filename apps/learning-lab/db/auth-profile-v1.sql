-- Optional additive migration; execute only against the specifically approved ABDF auth database.
-- It cannot alter credentials, role assignment, verified contacts or recovery state.
BEGIN;
ALTER TABLE abdf_auth_v2.credential
 ADD COLUMN IF NOT EXISTS profile_data jsonb,
 ADD COLUMN IF NOT EXISTS profile_revision integer NOT NULL DEFAULT 0,
 ADD COLUMN IF NOT EXISTS profile_tag text;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='abdf_auth_v2.credential'::regclass AND conname='profile_binding_v1') THEN
  ALTER TABLE abdf_auth_v2.credential ADD CONSTRAINT profile_binding_v1 CHECK(
   (profile_revision=0 AND profile_data IS NULL AND profile_tag IS NULL) OR
   (profile_revision>0 AND profile_data IS NOT NULL AND jsonb_typeof(profile_data)='object'
    AND octet_length(profile_data::text)<=196608 AND profile_tag IS NOT NULL AND profile_tag ~ '^[a-f0-9]{64}$'));
 END IF;
END; $$;
COMMIT;
