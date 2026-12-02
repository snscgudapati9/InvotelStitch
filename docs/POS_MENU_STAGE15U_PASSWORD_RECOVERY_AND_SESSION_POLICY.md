# Stage 15U — Isolated Password Recovery and Session Persistence

## Implemented
- Added `src/auth/AuthPasswordRecovery.jsx` with a reset-email request form and a password-update form.
- Added a Forgot password entry point to the isolated sign-in form.
- Connected the recovery screen only inside `AuthFlowSandbox.jsx`; it is not wired into the main application routes.
- Reset requests use Supabase Auth `resetPasswordForEmail()`; password changes use `updateUser({ password })` after the `PASSWORD_RECOVERY` event.
- Reset-request success text does not reveal whether an email is registered, matching Supabase's anti-enumeration behavior.
- Passwords are held only in component memory while the form is open; this code does not write them to localStorage, sessionStorage, or an application table.

## Redirect configuration gate
- No `redirectTo` URL is hardcoded because the deployed application origin and Supabase Auth allowed-redirect configuration have not been verified.
- When no explicit redirect is supplied, Supabase uses the configured Site URL.
- Before browser testing, configure the Supabase Site URL / allowed redirect URL to a deployed route that loads the recovery listener. Confirm the reset email actually returns to the application and emits `PASSWORD_RECOVERY`.
- The component accepts an explicit `redirectTo` prop for later verified configuration.

## Remember Me / session persistence finding
- The existing Supabase client is configured with `persistSession: true`, `autoRefreshToken: true`, and `detectSessionInUrl: true`.
- Therefore the current client persists the session by default. This stage does not add a decorative Remember Me checkbox that would not change the storage behavior.
- A true per-login Remember Me choice requires a deliberate Supabase client storage architecture (persistent storage versus tab-scoped storage) and separate browser verification. It is not represented as completed here.

## Security and limitations
- Recovery UI remains isolated in the test sandbox; the main app, E-Commerce, Staff Access, Store workflow, Sales, and Inventory are not rewired.
- No Auth users, passwords, invitations, role assignments, production schema, RLS, RPCs, or business data were changed.
- No production migration or deployment was performed.
- Not tested in a real browser because there is no approved Auth test account and redirect URL confirmation.
- No claim is made about email delivery, recovery redirect success, password update success, session expiry, or end-to-end logout.

## Verification basis
- Supabase current password guide: `resetPasswordForEmail()` does not disclose account existence; after recovery, update the password with `updateUser()`.
- Supabase JS client API documents the optional `redirectTo` parameter and PKCE recovery flow.


## Stage 15V — Dedicated Recovery Callback Route
- Added root-level `auth-recovery.html` and `src/auth/recovery-entry.jsx` as a separate Vite HTML entry point, without changing the main application route.
- Updated Vite multi-page build inputs so the recovery page is included in production build output.
- The reset request now supplies a same-origin callback URL: `/auth-recovery.html?flow=recovery`; the origin is taken from the browser at runtime and is not guessed or hardcoded.
- The recovery page listens for `PASSWORD_RECOVERY` and also checks the established session when mounted on the dedicated recovery route. This covers the case where URL processing emits the event before the React component subscribes.
- Invalid/expired recovery links show a fail-closed message rather than exposing the password update form without a session.
- **Still required in Supabase Dashboard:** add the deployed origin/path to Auth URL Configuration > Redirect URLs and verify the Site URL. No Supabase Auth settings were changed from this execution.
- **Still required:** run the Vercel deployment build and browser test with an approved isolated Auth test account. The repository status check is not a substitute for clicking a real email link.
- No main app auth integration, production Auth user, role, database, RLS, RPC, inventory, or Sales data changed.


## Stage 15W — Recovery Build Gate Correction
- Investigated the failed Vercel status on the previous PR head.
- Found that the Vite config referenced `auth-recovery.html`, but the recovery HTML and JSX entry had initially been committed to the repository default branch rather than the PR feature branch.
- Added both missing files directly to the PR feature branch and verified that GitHub can read them from the PR head:
  - `auth-recovery.html`
  - `src/auth/recovery-entry.jsx`
- Confirmed the feature branch also contains the Vite multi-page config, the password recovery component, and the sandbox callback wiring.
- The new Vercel status for the corrected PR head is pending. A successful build is not yet confirmed.
- No Supabase Auth URL settings were modified. The deployed production domain and redirect allowlist still need an authorized dashboard review before a live reset email can be tested.
- No Auth user, password, role, database schema, RLS policy, RPC, business data, Store, Sales, or Inventory was changed.
