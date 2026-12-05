import test from "node:test";
import assert from "node:assert/strict";
import {passwordAllowed,commonPasswordCount} from "../src/lib/password-policy.ts";
test("offline common and historically compromised corpus is loaded",()=>{
 assert.equal(commonPasswordCount,46483);
 for(const weak of ["password","12345678","Password1","qwerty123","aaaaaaaa"])assert.equal(passwordAllowed(weak),false);
});
test("minimum eight, context rejection, long passphrase, no arbitrary composition",()=>{
 assert.equal(passwordAllowed("short07"),false);
 assert.equal(passwordAllowed("fixture-owner123","fixture-owner"),false);
 assert.equal(passwordAllowed("own8Test"),true);
 assert.equal(passwordAllowed("four calm trails after autumn rain"),true);
 assert.equal(passwordAllowed("x".repeat(201)),false);
});
