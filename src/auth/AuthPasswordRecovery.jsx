import React, { useEffect, useState } from "react";
import { supabase } from "../supabaseClient";

/**
 * Isolated Supabase password recovery flow.
 * redirectTo is optional: when omitted, Supabase uses the configured Site URL.
 * The configured destination must load this component so PASSWORD_RECOVERY
 * can be handled in the browser.
 */
export default function AuthPasswordRecovery({ redirectTo, onBack }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY" && active) {
        setRecoveryReady(true);
        setMessage("Recovery link verified. Choose a new password.");
        setError("");
      }
    });

    // The URL flag identifies this dedicated recovery entry point. getSession
    // also covers the case where URL detection completed before this component mounted.
    const isRecoveryRoute = new URLSearchParams(window.location.search).get("flow") === "recovery";
    if (isRecoveryRoute) {
      supabase.auth.getSession().then(({ data: sessionData, error: sessionError }) => {
        if (!active) return;
        if (sessionError) {
          setError("We could not verify this recovery session. Request a new reset link.");
          return;
        }
        if (sessionData?.session) {
          setRecoveryReady(true);
          setMessage("Recovery session verified. Choose a new password.");
        } else {
          setError("This recovery link is invalid or expired. Request a new reset link.");
        }
      });
    }

    return () => {
      active = false;
      data?.subscription?.unsubscribe();
    };
  }, []);

  async function requestReset(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setMessage("");

    try {
      const normalizedEmail = email.trim().toLowerCase();
      const options = redirectTo ? { redirectTo } : undefined;
      const { error: requestError } = await supabase.auth.resetPasswordForEmail(
        normalizedEmail,
        options,
      );
      if (requestError) throw requestError;

      // Supabase intentionally does not reveal whether the email is registered.
      setMessage("If an account exists for this email, a password reset link will be sent.");
    } catch (err) {
      setError(err?.message || "Unable to request a password reset. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function updatePassword(event) {
    event.preventDefault();
    setError("");
    setMessage("");

    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setPassword("");
      setConfirmPassword("");
      setMessage("Password updated successfully. You can return to sign in.");
      setRecoveryReady(false);
    } catch (err) {
      setError(err?.message || "Unable to update the password. Request a new reset link.");
    } finally {
      setLoading(false);
    }
  }

  const fieldStyle = {
    boxSizing: "border-box",
    width: "100%",
    padding: "11px 12px",
    border: "1px solid #DDD3C4",
    borderRadius: 4,
    marginBottom: 16,
    fontSize: 15,
  };

  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "#FAF6EF", color: "#262220", fontFamily: "'IBM Plex Sans', sans-serif" }}>
      <section style={{ boxSizing: "border-box", width: "100%", maxWidth: 400, padding: 28, background: "#fff", border: "1px solid #DDD3C4", borderRadius: 8, boxShadow: "0 12px 36px rgba(38,34,32,0.08)" }}>
        <div style={{ fontSize: 12, letterSpacing: 1.5, color: "#9C3B2E", fontWeight: 700 }}>TANAH KITCHEN & BAR</div>
        <h1 style={{ margin: "8px 0 4px", fontSize: 24 }}>Reset password</h1>
        <p style={{ margin: "0 0 22px", color: "#5C554E", fontSize: 14 }}>
          {recoveryReady ? "Choose a new password for your staff account." : "We’ll send a secure reset link if this email belongs to an account."}
        </p>

        {recoveryReady ? (
          <form onSubmit={updatePassword}>
            <label htmlFor="invotel-new-password" style={{ display: "block", fontSize: 13, marginBottom: 6 }}>New password</label>
            <input id="invotel-new-password" type="password" autoComplete="new-password" required value={password} onChange={(event) => setPassword(event.target.value)} style={fieldStyle} />
            <label htmlFor="invotel-confirm-password" style={{ display: "block", fontSize: 13, marginBottom: 6 }}>Confirm new password</label>
            <input id="invotel-confirm-password" type="password" autoComplete="new-password" required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} style={fieldStyle} />
            <button type="submit" disabled={loading} style={{ width: "100%", padding: "11px 14px", border: 0, borderRadius: 4, background: "#9C3B2E", color: "#fff", fontSize: 14, fontWeight: 600, cursor: loading ? "wait" : "pointer" }}>
              {loading ? "Updating…" : "Update password"}
            </button>
          </form>
        ) : (
          <form onSubmit={requestReset}>
            <label htmlFor="invotel-reset-email" style={{ display: "block", fontSize: 13, marginBottom: 6 }}>Work email</label>
            <input id="invotel-reset-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} style={fieldStyle} />
            <button type="submit" disabled={loading} style={{ width: "100%", padding: "11px 14px", border: 0, borderRadius: 4, background: "#9C3B2E", color: "#fff", fontSize: 14, fontWeight: 600, cursor: loading ? "wait" : "pointer" }}>
              {loading ? "Sending…" : "Send reset link"}
            </button>
          </form>
        )}

        {error && <p role="alert" style={{ color: "#9C3B2E", fontSize: 13, margin: "14px 0 0" }}>{error}</p>}
        {message && <p role="status" style={{ color: "#5C7A5C", fontSize: 13, margin: "14px 0 0" }}>{message}</p>}
        <button type="button" onClick={onBack} style={{ marginTop: 18, padding: 0, border: 0, background: "transparent", color: "#9C3B2E", fontSize: 13, cursor: "pointer" }}>
          Back to sign in
        </button>
      </section>
    </main>
  );
}
