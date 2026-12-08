-- Existing dedicated runtime role; no INSERT, DELETE, DDL or new account privileges.
BEGIN;
GRANT UPDATE (profile_data,profile_revision,profile_tag) ON abdf_auth_v2.credential TO :"runtime_role";
COMMIT;
