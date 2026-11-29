# Stage 15M — Application-Wide Authentication Integration Gate

**Status:** Source audit completed; integration blockers documented. No application code or production data changed.

## 1. Executive finding

Supabase authentication is not yet the application-wide identity boundary. The current source contains separate access paths:

1. The main `src/App.jsx` application still uses a browser-local shared PIN gate and localStorage-backed user/role values.
2. `src/auth/AuthLogin.jsx` is an isolated email/password sign-in component and is not imported by the main App.
3. `src/ECommerceModule.jsx` independently manages a Supabase session and uses an email/role lookup for the store catalogue.

These paths are not a single consistent authentication and authorization flow. Do not treat the full application as production-secure or staff-role protected until they are unified and tested.

## 2. Source evidence

### Main application — legacy PIN and client-controlled role state

In `src/App.jsx`:
- Lines 831–839 initialize and persist `currentUser` in localStorage.
- Lines 840–848 initialize and persist `currentRole` in localStorage; module visibility is derived from this browser value.
- Lines 863–884 implement the shared PIN state and sessionStorage unlock flag.
- Lines 1763–1765 return the PIN gate when a PIN is configured.

The Settings module explicitly describes this PIN as a basic shared lock, not individual user accounts, and warns that anyone who knows it can edit everything.

### Isolated Auth login shell

In `src/auth/AuthLogin.jsx`:
- Uses `supabase.auth.signInWithPassword`.
- Does not assign roles.
- Expects a parent callback to resolve the signed-in identity against trusted server-side role records.

Repository source inspection confirms `src/App.jsx` does not import or render this component.

### E-Commerce / Store module

In `src/ECommerceModule.jsx`:
- Loads a Supabase session with `getSession` and listens for auth changes.
- Sends a passwordless sign-in link with `signInWithOtp` and `shouldCreateUser: false`.
- Reads `app_user_roles` for non-Owner users and distinguishes Store Manager and Department User.
- Uses the Owner email constant to identify the Owner path.

This is a separate sign-in experience from the isolated password login shell and from the main app's PIN gate.

### Browser client configuration

`src/supabaseClient.js` uses the project URL and a publishable browser key, with session persistence, token refresh, and URL session detection enabled. No service-role key was observed in this client file.

## 3. Risks and required decisions

- Browser localStorage role values must never be used as authorization evidence.
- A shared PIN is not a substitute for authenticated staff identity or server-side role enforcement.
- Main application modules need an authenticated identity and trusted role/permission source before access is granted.
- The Store module's separate login flow should be reconciled with the main app rather than creating two competing session experiences.
- Confirm the intended sign-in method for staff (password or magic link) before implementation.
- Confirm whether the current Owner email constant is the approved Owner identity before using it as an authorization source.
- Verify every backend read/write path with RLS or narrowly scoped RPCs; hiding navigation items is not authorization.

## 4. Recommended integration sequence

1. Keep the current Sales and inventory functionality unchanged while designing the auth boundary.
2. Establish one application-level Supabase session provider and one sign-in/sign-out experience.
3. Resolve roles from trusted database records or protected RPCs; never from localStorage or user-editable metadata.
4. Apply module-level authorization in the UI only as a usability layer, with database/RPC enforcement as the security boundary.
5. Migrate the Store module to consume the shared session and trusted role result.
6. Remove the shared PIN as an authorization mechanism only after the new flow is complete and acceptance-tested.
7. Test Owner, central Store Manager, Department User, inactive staff, unassigned staff, expired session, and cross-department access in an isolated environment.
8. Preserve existing Sales module behavior and inventory records with regression tests before release.

## 5. Explicit non-goals in this stage

- No login flow rewiring.
- No role mapping or authorization policy changes.
- No shared PIN removal.
- No production migrations, Auth user creation, invitations, role assignments, or data writes.
- No claim of browser E2E or staff acceptance testing.

## 6. Release gate

The application-wide authentication integration remains **BLOCKED** until the sign-in method, Owner identity, trusted role lookup contract, and isolated test environment are confirmed. PR #15 remains draft and unmerged.
