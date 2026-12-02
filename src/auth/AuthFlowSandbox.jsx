import React, { useState } from "react";
import AuthLogin from "./AuthLogin";
import AuthPasswordRecovery from "./AuthPasswordRecovery";
import { AuthProvider, useAuth } from "./AuthProvider";

/**
 * Isolated integration harness for validating the Supabase sign-in/session
 * lifecycle. It deliberately never grants an application role.
 */
function AuthFlowPanel() {
  const { user, authStatus, signOut } = useAuth();
  const [showRecovery, setShowRecovery] = useState(false);

  if (authStatus === "loading" || authStatus === "resolving_role") {
    return <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#FAF6EF", color: "#262220" }}>
      <p>Checking secure session…</p>
    </main>;
  }

  if (!user) return showRecovery
    ? <AuthPasswordRecovery redirectTo={`${window.location.origin}/auth-recovery.html?flow=recovery`} onBack={() => setShowRecovery(false)} />
    : <AuthLogin onForgotPassword={() => setShowRecovery(true)} />;

  const labels = {
    unassigned: "Signed in, but no application role is assigned. Access remains blocked.",
    inactive: "This staff account is inactive. Access remains blocked.",
    unsupported_role: "This account has an unsupported role. Access remains blocked.",
    verification_error: "We could not verify staff access. Please contact the administrator.",
    authorized: "Role verified by the supplied resolver.",
  };

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "#FAF6EF", color: "#262220", fontFamily: "'IBM Plex Sans', sans-serif" }}>
      <section style={{ width: "100%", maxWidth: 440, padding: 28, background: "#fff", border: "1px solid #DDD3C4", borderRadius: 8 }}>
        <div style={{ color: "#9C3B2E", fontSize: 12, fontWeight: 700, letterSpacing: 1.2 }}>TANAH KITCHEN & BAR</div>
        <h1 style={{ fontSize: 24, margin: "8px 0" }}>Authentication check</h1>
        <p style={{ fontSize: 14, color: "#5C554E" }}>Signed in as {user.email || "verified user"}</p>
        <p role="status" style={{ padding: 12, background: "#FAF6EF", borderRadius: 4, fontSize: 14 }}>
          <strong>Status: {authStatus}</strong><br />
          {labels[authStatus] || "Access is not granted."}
        </p>
        <button type="button" onClick={() => void signOut()} style={{ padding: "10px 16px", border: 0, borderRadius: 4, background: "#9C3B2E", color: "#fff", cursor: "pointer" }}>
          Sign out
        </button>
        <p style={{ marginTop: 16, color: "#756D64", fontSize: 12 }}>
          Test harness only. It never grants Owner, Store Manager, Purchasing Manager, or Department User permissions.
        </p>
      </section>
    </main>
  );
}

export default function AuthFlowSandbox() {
  const denyAllRoleResolution = async () => ({ status: "unassigned" });

  return (
    <AuthProvider resolveRole={denyAllRoleResolution}>
      <AuthFlowPanel />
    </AuthProvider>
  );
}
