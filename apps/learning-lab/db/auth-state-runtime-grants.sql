-- psql -v runtime_role=<approved dedicated existing LOGIN role> -f auth-state-runtime-grants.sql
-- No password provisioning, role creation, superuser, credential INSERT or DELETE granted.
BEGIN;
GRANT USAGE ON SCHEMA abdf_auth_v2 TO :"runtime_role";
GRANT SELECT ON abdf_auth_v2.credential TO :"runtime_role";
GRANT UPDATE (active_tag,rotated_hash,reset_digest,reset_expires,updated_at) ON abdf_auth_v2.credential TO :"runtime_role";
GRANT SELECT,INSERT,UPDATE ON abdf_auth_v2.budget TO :"runtime_role";
COMMIT;
