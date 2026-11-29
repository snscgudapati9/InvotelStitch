# Stage 15Q — Shared Authentication Foundation Implementation Readiness

## Outcome
Completed a file-level integration audit and prepared the safe implementation boundary for a single application-wide Supabase session provider. No runtime authentication behavior was changed because the approved sign-in method and staff-role policy are still unconfirmed, and production currently has zero Auth users.

## Exact source baseline inspected

### `src/supabaseClient.js`
- Exports one browser Supabase client using the project's publishable key.
- Session persistence, token auto-refresh, and URL session detection are enabled.
- No service-role key is present in this source file.

### `src/auth/AuthLogin.jsx`
- Implements email + password sign-in via `signInWithPassword`.
- Does not create accounts or assign roles.
- Calls an optional `onSignedIn` callback with the returned user.
- It is isolated and not currently wired into `App.jsx`.

### `src/ECommerceModule.jsx`
- Owns a separate `getSession()` call and `onAuthStateChange` subscription.
- Uses passwordless OTP email link with `shouldCreateUser: false`.
- Resolves access by signed-in email and `app_user_roles`.
- Uses a client-side Owner email comparison to show Owner-only panels.
- Contains its own sign-out button.
- Department User and Store Manager role lookup remains email-based.

### `src/App.jsx`
- Main app imports E-Commerce but does not import the isolated AuthLogin component.
- Main app persists `currentUser` and `currentRole` in localStorage.
- Main module visibility is derived from localStorage-backed `currentRole`.
- Shared PIN and unlocked state use local storage/session storage.
- The main app still has a name-entry prompt and legacy PIN gate.
- E-Commerce is rendered as a child module; it currently manages a separate Supabase auth experience.

### `src/StaffAccessManagement.jsx`
- Uses `supabase.auth.getUser()` separately.
- Owner gate is an email comparison in the component.
- Staff assignment UI manages Department User email + one department only.
- It does not provision Auth accounts.

## Integration risk
Wiring the current password-only `AuthLogin` directly into the main app would conflict with the E-Commerce module's existing OTP flow. Simply adding a provider without replacing child subscriptions and without trusted role resolution would create two competing auth/session authorities. Replacing localStorage roles before Auth accounts and role identity mapping exist could lock out current staff.

## Proposed shared-provider contract
A future `src/auth/AuthProvider.jsx` should own exactly one Supabase session lifecycle and expose:
- `session`, `user`, `authStatus`;
- trusted `role`, `departmentId`, and explicit resolution state;
- `signIn`, `signOut`, and a controlled `refreshRole` operation.

Required states: `loading`, `signed_out`, `resolving_role`, `authorized`, `inactive`, `unassigned`, `unsupported_role`, and `verification_error`.

Rules:
- No authorization decision from localStorage, sessionStorage, browser-supplied role strings, or user-editable metadata.
- Clear protected role/module state on sign-out, session expiry, or role lookup failure.
- UI role gates are presentation only; database RLS/RPC remain authoritative.
- One central Store Manager continues to serve all departments.
- Do not add a second auth listener in child modules after provider integration.
- Keep Sales and inventory behavior unchanged.

## Proposed integration sequence
1. Confirm Owner identity, current Store Manager human identity, staff list, and role multiplicity policy.
2. Confirm one sign-in method: magic link is the current recommendation because E-Commerce already uses it; password login remains a valid alternative. Do not run both as parallel first-release flows.
3. In an isolated environment, provision test Auth identities and verify email redirect/delivery for the selected method.
4. Implement the shared provider and trusted role resolver against the approved stable identity mapping.
5. Convert `ECommerceModule` to consume provider state; remove its independent sign-in/session listener only after provider behavior passes tests.
6. Convert main `App.jsx` module access to trusted role state; keep localStorage only for harmless preferences and operational drafts, not permissions.
7. Convert `StaffAccessManagement` Owner checks to trusted role state while retaining server-side Owner RPC enforcement.
8. Remove the shared PIN as an access control only after every protected route and backend operation has passed the acceptance matrix.
9. Run build, unit, isolated RLS/RPC, browser E2E, Sales regression, and inventory preservation checks before production release.

## Stage 15Q status
- Read-only source audit and implementation contract completed.
- No React source code changed.
- No production schema/data/policies/functions changed.
- No Auth users or invitations created.
- No migration generated or applied.
- No build or browser E2E test executed by this audit.
- PR remains draft and unmerged; Vercel status must be checked against the latest commit.
