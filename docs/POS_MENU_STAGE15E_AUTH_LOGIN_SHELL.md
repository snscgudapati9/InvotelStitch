# Stage 15E — Staff Email + Password Sign-in Shell

**Status:** Isolated UI component prepared on the existing draft PR branch. It is not wired into the live app entry flow.

## What was added

- `src/auth/AuthLogin.jsx`
- Uses the existing `src/supabaseClient.js` singleton and installed `@supabase/supabase-js` dependency.
- Calls `supabase.auth.signInWithPassword({ email, password })`.
- Shows loading and authentication errors.
- Has no public sign-up path.
- Does not assign roles, read browser-selected roles, or grant module access.
- Calls the optional `onSignedIn(user)` callback only after Supabase returns a user.

## Why it is not yet connected to App.jsx

Current production Auth audit found:
- `auth.users` has 0 rows.
- `public.app_user_roles` has one active `STORE_MANAGER` assignment and is currently keyed by email.
- The existing app still uses localStorage `currentRole`, sessionStorage PIN unlock and Google Apps Script/localStorage data sync.

Connecting this component as the app's only gate now would lock existing staff out because no Auth users have been provisioned. Connecting it while continuing to trust localStorage roles would create a misleading security boundary. Therefore the existing app entry, PIN, role UI, and data-sync behaviour are deliberately unchanged.

## Activation sequence

1. Owner confirms the exact staff account list and verifies which person owns each existing role assignment.
2. Create/invite accounts through a controlled Auth administration process (never public self-registration).
3. Add a trusted role-to-Auth-UUID binding and test its RLS policies in an isolated environment.
4. Add a session bootstrap that validates the user with Supabase Auth and resolves active roles from the trusted database mapping.
5. Integrate the login gate behind a staged rollout flag, preserving existing Google Sheets data access until compatibility/regression tests pass.
6. Test sign-in, wrong password, sign-out, expired session, role revocation, and every role's allowed/denied module and database actions.
7. Only then plan a production cutover, with a rollback route and explicit Owner approval.

## Security notes

- The publishable key in the browser client is intended for public-client use; it is not a service-role key.
- No service-role/secret key was added to frontend code.
- The login component is authentication UI only. It is not authorization.
- Never trust `localStorage.currentRole`, `sessionStorage.unlocked`, or `user_metadata` for server authorization.
- Database RLS/RPC must enforce each protected operation independently.
- Do not enable public sign-ups for employee account provisioning.

## Validation and safety

- Component source added; no production deployment or Auth configuration change.
- No Auth user created, no password set, no email sent.
- No production migration, role-table update, RLS change or business-data change.
- No app gate or existing login/PIN flow changed.
- Build/browser tests have not been run in this execution. The component must be integrated and tested in a controlled environment before activation.
