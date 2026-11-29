const ALLOWED_ROLES = new Set(["OWNER", "PURCHASING_MANAGER", "STORE_MANAGER", "DEPARTMENT_USER"]);
const TERMINAL_STATES = new Set(["inactive", "unassigned", "unsupported_role", "verification_error"]);

export function normalizeRoleResolution(result) {
  if (!result || typeof result !== "object") {
    return { status: "verification_error", role: null, departmentId: null };
  }

  if (TERMINAL_STATES.has(result.status)) {
    return { status: result.status, role: null, departmentId: null };
  }

  const role = typeof result.role === "string" ? result.role.trim().toUpperCase() : "";
  const departmentId = typeof result.departmentId === "string" && result.departmentId.trim()
    ? result.departmentId.trim()
    : null;

  if (result.status !== "authorized" || !ALLOWED_ROLES.has(role)) {
    return { status: "unsupported_role", role: null, departmentId: null };
  }

  if (role === "DEPARTMENT_USER" && !departmentId) {
    return { status: "verification_error", role: null, departmentId: null };
  }

  if (role !== "DEPARTMENT_USER" && departmentId) {
    return { status: "verification_error", role: null, departmentId: null };
  }

  return { status: "authorized", role, departmentId };
}

export function authSnapshot(session, roleResolution = null) {
  if (!session?.user?.id) {
    return {
      session: null,
      user: null,
      authStatus: "signed_out",
      role: null,
      departmentId: null,
    };
  }

  const normalized = normalizeRoleResolution(roleResolution);
  return {
    session,
    user: session.user,
    authStatus: normalized.status,
    role: normalized.role,
    departmentId: normalized.departmentId,
  };
}
