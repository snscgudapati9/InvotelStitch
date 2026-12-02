# Stage 15S — Isolated Authentication Flow Sandbox

## Delivered
- Added `src/auth/AuthFlowSandbox.jsx`, an isolated composition of the existing email/password sign-in form and the shared AuthProvider.
- It displays the Supabase session state, signed-in email, fail-closed access status, and sign-out action.
- The sandbox injects a deliberate `unassigned` resolver. It never grants any application role or module permission.
- The existing Supabase client already enables session persistence and automatic token refresh; this sandbox consumes that client configuration without storing passwords itself.

## Manual verification path
1. Render `AuthFlowSandbox` only from a temporary developer-only route or local test harness; do not add it to the production navigation.
2. Submit an invalid email/password pair and confirm the form displays the Supabase error and remains signed out.
3. With a separately provisioned, approved test Auth account, sign in and confirm the session panel appears with status `unassigned`.
4. Refresh the sandbox page and confirm Supabase restores the session while the role remains unassigned.
5. Select Sign out and confirm the login form returns; refresh again and confirm no session is restored.
6. Confirm no module or business data is accessible from this sandbox.

## Limits and safety
- No production Auth account was created; no credentials were requested or stored by this change.
- No production role resolver is connected; no role is granted in this harness.
- No Remember Me control, password reset flow, signup, staff provisioning, or redirect configuration was changed.
- Sandbox is not wired into `App.jsx` or production routes.
- Invalid-credential, successful-login, refresh-persistence and sign-out checks require a separately approved test Auth account and browser session. They have not been executed here.
- Unit tests/build status are tracked separately; a successful Vercel commit check does not prove these browser scenarios.
- No database schema, RLS, RPC, production data, Store workflow, Sales module, inventory, or deployment changes.
