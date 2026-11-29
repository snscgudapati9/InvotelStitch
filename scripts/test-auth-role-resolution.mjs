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

test("preserves inactive and unassigned denials without role data", () => {
  for (const status of ["inactive", "unassigned"]) {
    assert.deepEqual(normalizeRoleResolution({ status, role: "OWNER", departmentId: "dept-1" }), {
      status, role: null, departmentId: null,
    });
  }
});

test("clears role data when there is no authenticated session", () => {
  assert.deepEqual(authSnapshot(null, { status: "authorized", role: "OWNER" }), {
    session: null, user: null, authStatus: "signed_out", role: null, departmentId: null,
  });
});

test("returns only validated role context for an authenticated session", () => {
  const session = { access_token: "test-token", user: { id: "auth-user-1", email: "staff@example.test" } };
  const snapshot = authSnapshot(session, { status: "authorized", role: "DEPARTMENT_USER", departmentId: "dept-7" });
  assert.equal(snapshot.session, session);
  assert.equal(snapshot.user, session.user);
  assert.equal(snapshot.authStatus, "authorized");
  assert.equal(snapshot.role, "DEPARTMENT_USER");
  assert.equal(snapshot.departmentId, "dept-7");
});

test("does not accept user metadata or session claims as role authority", () => {
  const session = { user: { id: "auth-user-2", user_metadata: { role: "OWNER" }, app_metadata: { role: "OWNER" } } };
  const snapshot = authSnapshot(session);
  assert.equal(snapshot.authStatus, "verification_error");
  assert.equal(snapshot.role, null);
  assert.equal(snapshot.departmentId, null);
});
