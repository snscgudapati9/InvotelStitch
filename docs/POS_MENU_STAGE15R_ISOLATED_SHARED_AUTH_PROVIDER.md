# Stage 15R — Isolated Shared Authentication Provider

## Delivered
- Added `src/auth/AuthProvider.jsx` as an isolated provider around the existing shared Supabase browser client.
- The provider owns one `onAuthStateChange` subscription and initial `getSession()` check.
- Exposes session, user, explicit auth status, trusted role, department ID, sign-out, and role refresh through `useAuth()`.
- Added `src/auth/roleResolution.js` to normalize and fail closed on role resolver results.
- Added dependency-free Node test coverage in `scripts/test-auth-role-resolution.mjs`.

## Security behavior
- No password is persisted by this provider; Supabase Auth owns credential handling.
- No role is read from localStorage, sessionStorage, user metadata, or browser-supplied claims.
- Resolver must be supplied by the integrating application and must obtain role data from a trusted backend/database policy boundary.
- Unknown roles, malformed resolver output, and missing Department User department IDs fail closed.
- A Department User must have one department; non-Department-User roles must not carry a department ID.
- Session changes invalidate stale asynchronous role lookups; sign-out clears role and department state immediately.

## Deliberate limitations
- Provider is not imported or wired into `App.jsx`, `ECommerceModule.jsx`, or `StaffAccessManagement.jsx`.
- No production role resolver is connected. The production role table is still email-keyed and has no Auth UUID mapping; production has no Auth users in the last audit.
- No sign-in method decision is made here. Existing isolated Email + Password form remains separate; the existing E-Commerce OTP flow is not changed.
- No Remember Me UI, password reset UI, signup, account provisioning, invitations, migration, schema/policy/function change, or production data write is included.
- No existing Store Manager assignment, Store workflow, Sales module, or inventory data is touched.

## Verification
Run:
```bash
node --test scripts/test-auth-role-resolution.mjs
```
The tests cover allowed roles, Department User department binding, unknown roles, malformed resolver results, and signed-out state clearing.
Build and browser tests must still be run in an available project runtime before integration. This provider is scaffolding only and is not active in the live app.
