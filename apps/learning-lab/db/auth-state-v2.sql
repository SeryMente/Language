-- Apply only to an isolated, explicitly approved ABDF PostgreSQL database.
-- No DROP, ALTER of existing application tables or production data migration.
BEGIN;
CREATE SCHEMA IF NOT EXISTS abdf_auth_v2;
REVOKE ALL ON SCHEMA abdf_auth_v2 FROM PUBLIC;
CREATE TABLE IF NOT EXISTS abdf_auth_v2.installation (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 scope_tag text NOT NULL UNIQUE CHECK(scope_tag ~ '^[a-f0-9]{64}$')
);
CREATE TABLE IF NOT EXISTS abdf_auth_v2.credential (
 scope_tag text NOT NULL REFERENCES abdf_auth_v2.installation(scope_tag),
 account_key text NOT NULL CHECK(account_key='owner' OR account_key ~ '^student-[a-f0-9-]{36}$'),
 baseline_tag text NOT NULL CHECK(baseline_tag ~ '^[a-f0-9]{64}$'),
 active_tag text NOT NULL CHECK(active_tag ~ '^[a-f0-9]{64}$'),
 rotated_hash text CHECK(rotated_hash IS NULL OR rotated_hash ~ '^scrypt2[$][a-f0-9]{32}[$][a-f0-9]{128}$'),
 reset_digest text UNIQUE CHECK(reset_digest IS NULL OR reset_digest ~ '^[a-f0-9]{64}$'),
 reset_expires timestamptz,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(scope_tag,account_key),
 CHECK((reset_digest IS NULL)=(reset_expires IS NULL)),
 CHECK(rotated_hash IS NOT NULL OR active_tag=baseline_tag)
);
-- Fixed-size bucket domain. Expired counters are overwritten in-place; no append-only growth.
CREATE TABLE IF NOT EXISTS abdf_auth_v2.budget (
 scope_tag text NOT NULL REFERENCES abdf_auth_v2.installation(scope_tag),
 purpose text NOT NULL CHECK(purpose IN ('login-global','login-ip','login-pair','login-account','recover-global','recover-ip','recover-account','complete-global','complete-ip')),
 bucket integer NOT NULL CHECK(bucket>=0 AND bucket<2048),
 window_start timestamptz NOT NULL,
 hits integer NOT NULL CHECK(hits>0),
 PRIMARY KEY(scope_tag,purpose,bucket)
);
REVOKE ALL ON ALL TABLES IN SCHEMA abdf_auth_v2 FROM PUBLIC;
COMMIT;
