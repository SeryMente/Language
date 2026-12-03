import test from "node:test";
import assert from "node:assert/strict";
import { createSessionToken, verifySessionToken, isAuthenticatedOwner, isOwner, SESSION_TTL } from "../src/lib/auth-core.ts";
const secret = "synthetic-test-secret-not-a-real-key-012345";
const temporary = { username: "test-owner", email: "", passwordHash: "synthetic-hash-1", forcePasswordChange: true };
const changed = { ...temporary, passwordHash: "synthetic-hash-2", forcePasswordChange: false };
test("bootstrap token permits password rotation but denies protected resources", () => {
  const user = verifySessionToken(createSessionToken(temporary, secret, 100), temporary, secret, 101);
  assert.ok(isAuthenticatedOwner(user));
  assert.equal(isOwner(user), false);
});
test("rotation invalidates old session; new credential can access", () => {
  const old = createSessionToken(temporary, secret, 100);
  assert.equal(verifySessionToken(old, changed, secret, 101), null);
  assert.ok(isOwner(verifySessionToken(createSessionToken(changed, secret, 100), changed, secret, 101)));
});
test("expiry, wrong identity, wrong secret, tampering and malformed input fail closed", () => {
  const token = createSessionToken(changed, secret, 100);
  assert.equal(verifySessionToken(token, changed, secret, 100 + SESSION_TTL), null);
  assert.equal(verifySessionToken(token, {...changed, username:"other"}, secret, 101), null);
  assert.equal(verifySessionToken(token, changed, secret+"different", 101), null);
  assert.equal(verifySessionToken(token+"x", changed, secret, 101), null);
  assert.equal(verifySessionToken("bad", changed, secret, 101), null);
});
