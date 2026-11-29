import assert from "node:assert/strict";
import { test } from "node:test";
import { authSnapshot, normalizeRoleResolution } from "../src/auth/roleResolution.js";

test("accepts an approved Owner role without a department", () => {
  assert.deepEqual(normalizeRoleResolution({ status: "authorized", role: "owner" }), {
    status: "authorized", role: "OWNER", departmentId: null,
  });
});

test("requires a department for Department User", () => {
  assert.equal(normalizeRoleResolution({ status: "authorized", role: "DEPARTMENT_USER" }).status, "verification_error");
  assert.equal(normalizeRoleResolution({ status: "authorized", role: "DEPARTMENT_USER", departmentId: "dept-1" }).status, "authorized");
});

test("rejects unknown roles and unexpected department bindings", () => {
  assert.equal(normalizeRoleResolution({ status: "authorized", role: "CASHIER" }).status, "unsupported_role");
  assert.equal(normalizeRoleResolution({ status: "authorized", role: "STORE_MANAGER", departmentId: "dept-1" }).status, "verification_error");
});

test("fails closed for missing or malformed resolver output", () => {
  assert.equal(normalizeRoleResolution(null).status, "verification_error");
  assert.equal(normalizeRoleResolution({ status: "authorized", role: "OWNER " }).role, "OWNER");
  assert.equal(normalizeRoleResolution({ status: "authorized", role: "OWNER" }).status, "authorized");
});

test("clears role data when there is no authenticated session", () => {
  assert.deepEqual(authSnapshot(null, { status: "authorized", role: "OWNER" }), {
    session: null, user: null, authStatus: "signed_out", role: null, departmentId: null,
  });
});
