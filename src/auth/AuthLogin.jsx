import React, { useState } from "react";
import { supabase } from "../supabaseClient";

/**
 * InvotelStitch staff sign-in form.
 *
 * Deliberately sign-in only: public self-registration is not exposed.
 * This component does not assign roles or authorize modules. The parent must
 * resolve the signed-in identity against trusted server-side role records.
 */
export default function AuthLogin({ onSignedIn, onForgotPassword }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);

    try {
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (signInError) throw signInError;
      if (!data.user) throw new Error("Sign-in completed without a user identity.");

      // No role is read from localStorage or user-editable metadata here.
      onSignedIn?.(data.user);
    } catch (err) {
      setError(err?.message || "Unable to sign in. Check your credentials.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "grid",
        placeItems: "center",
        padding: 24,
        background: "#FAF6EF",
        color: "#262220",
        fontFamily: "'IBM Plex Sans', sans-serif",
      }}
    >
      <form
        onSubmit={submit}
        style={{
          width: "100%",
          maxWidth: 380,
          padding: 28,
          background: "#fff",
          border: "1px solid #DDD3C4",
          borderRadius: 8,
          boxShadow: "0 12px 36px rgba(38,34,32,0.08)",
        }}
      >
        <div style={{ fontSize: 12, letterSpacing: 1.5, color: "#9C3B2E", fontWeight: 700 }}>
          TANAH KITCHEN & BAR
        </div>
        <h1 style={{ margin: "8px 0 4px", fontSize: 25, fontWeight: 700 }}>
          InvotelStitch
        </h1>
        <p style={{ margin: "0 0 22px", color: "#5C554E", fontSize: 14 }}>
          Sign in with your staff account
        </p>

        <label htmlFor="invotel-auth-email" style={{ display: "block", fontSize: 13, marginBottom: 6 }}>
          Work email
        </label>
        <input
          id="invotel-auth-email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          style={{
            boxSizing: "border-box",
            width: "100%",
            padding: "11px 12px",
            border: "1px solid #DDD3C4",
            borderRadius: 4,
            marginBottom: 16,
            fontSize: 15,
          }}
        />

        <label htmlFor="invotel-auth-password" style={{ display: "block", fontSize: 13, marginBottom: 6 }}>
          Password
        </label>
        <input
          id="invotel-auth-password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          style={{
            boxSizing: "border-box",
            width: "100%",
            padding: "11px 12px",
            border: "1px solid #DDD3C4",
            borderRadius: 4,
            marginBottom: 18,
            fontSize: 15,
          }}
        />

        {error && (
          <p role="alert" style={{ color: "#9C3B2E", fontSize: 13, margin: "0 0 14px" }}>
            {error}
          </p>
        )}
        {message && (
          <p role="status" style={{ color: "#5C7A5C", fontSize: 13, margin: "0 0 14px" }}>
            {message}
          </p>
        )}

        {onForgotPassword && (
          <button
            type="button"
            onClick={onForgotPassword}
            style={{ display: "block", margin: "-6px 0 16px auto", padding: 0, border: 0, background: "transparent", color: "#9C3B2E", fontSize: 12, cursor: "pointer" }}
          >
            Forgot password?
          </button>
        )}

        <button
          type="submit"
          disabled={loading}
          style={{
            width: "100%",
            padding: "11px 14px",
            border: 0,
            borderRadius: 4,
            background: loading ? "#B98A82" : "#9C3B2E",
            color: "#fff",
            fontSize: 14,
            fontWeight: 600,
            cursor: loading ? "wait" : "pointer",
          }}
        >
          {loading ? "Signing in…" : "Sign in"}
        </button>

        <p style={{ margin: "16px 0 0", color: "#756D64", fontSize: 12, lineHeight: 1.5 }}>
          Accounts are created and managed by the authorized administrator. Public sign-up is disabled.
        </p>
      </form>
    </main>
  );
}
