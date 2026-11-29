# Stage 15N — Unified Authentication Architecture Blueprint

**Status:** Architecture blueprint committed for review. No application code, Supabase schema, Auth users, or production data changed.

## 1. Objective

Create one consistent authentication and authorization boundary for InvotelStitch across the main operations application and the Store / E-Commerce workflow, while preserving Sales, inventory, and the single central Store Manager workflow.

## 2. Current source baseline

The current branch has three separate patterns:

- Main `src/App.jsx`: browser-local shared PIN, localStorage `currentUser`, and localStorage `currentRole`.
- `src/auth/AuthLogin.jsx`: isolated Supabase email/password sign-in component, not currently wired into the main App.
- `src/ECommerceModule.jsx`: its own Supabase session listener and passwordless email-link flow.

The browser Supabase client uses the publishable key and session persistence. This is appropriate for a browser client; privileged service-role credentials must remain server-side.

## 3. Recommended sign-in decision

**Recommended default for the first unified release: Supabase email magic link (passwordless), with public account creation disabled.**

Why:
- The Store module already uses `signInWithOtp` with `shouldCreateUser: false`.
- It avoids asking restaurant staff to create and remember another password.
- It provides one consistent sign-in experience without changing the existing backend role model.

Conditions:
- Every staff member must have access to their assigned work email.
- Email delivery, redirect URLs, and allowed redirect domains must be configured and tested.
- Staff who cannot reliably access email need a separately designed recovery path; do not silently fall back to the shared PIN.

Password sign-in remains a valid alternative, but should be selected only if the Owner prefers managed passwords and accepts the password reset/support workflow. Do not maintain two competing login methods in the initial rollout.

## 4. Target architecture

```text
Browser
  |
  v
Single App Auth Provider
  |-- getSession / onAuthStateChange
  |-- one sign-in screen (magic link)
  |-- sign-out / expired-session handling
  |
  v
Trusted Role Resolver
  |-- authenticated user identity from Supabase session
  |-- protected role lookup (database / narrow RPC)
  |-- active status and department assignment
  |
  v
App Shell + Module Navigation
  |-- Owner
  |-- Store Manager (one central person/role)
  |-- Department User (department-scoped)
  |
  v
Database authorization boundary
  |-- RLS policies
  |-- authenticated, narrowly scoped RPCs
  |-- no trust in localStorage role values
```

The UI role result controls navigation and presentation only. Every sensitive data operation must independently enforce authorization through RLS or a narrowly scoped database function.

## 5. Role resolution contract

Resolve the signed-in user using the verified Supabase Auth identity (stable user ID / `auth.uid()`). The trusted role record must be tied to that identity, not to a browser-supplied role string.

Expected application roles:
- **Owner:** full authorized oversight and staff administration.
- **Store Manager:** one central Store Manager receives and reviews indents from every department; do not create a Store Manager per department.
- **Department User:** access restricted to the user's assigned active department and its own indent workflow.

For each session, role resolution must return a clear state:
- `authorized` with role and, for Department User, department ID;
- `inactive`;
- `unassigned`;
- `unsupported_role`;
- `verification_error`.

Fail closed: if role lookup fails, returns duplicates, or returns an inactive assignment, do not expose protected modules.

**Identity mapping gate:** Current source uses an Owner email constant and email-based role lookup. Before implementation, confirm the approved Owner identity and inspect the existing `app_user_roles` schema/migrations to decide whether to add a stable Auth user ID mapping. Do not assume the email constant proves the human identity.

## 6. Shared session provider responsibilities

One application-level provider should:
1. Read the existing Supabase session once at app startup.
2. Subscribe to auth state changes once and clean up the subscription.
3. Resolve trusted role data after sign-in and on session refresh.
4. expose `session`, `user`, `role`, `departmentId`, `authStatus`, `signIn`, and `signOut`.
5. clear role and protected module state on sign-out, expiry, or verification failure.
6. avoid duplicate `getSession` and auth subscriptions inside child modules.

The main app and E-Commerce module should consume this provider. Remove the E-Commerce module's independent login/session UI only after shared-provider behavior is verified.

## 7. Migration plan (non-destructive)

### Phase A — Auth foundation
- Add shared Auth provider and unified magic-link sign-in view.
- Keep existing login shell available until the new route is verified.
- Do not remove or change legacy data persistence yet.

### Phase B — Trusted role resolution
- Inspect schema, constraints, RLS, and existing role assignment RPCs.
- Decide and document stable Auth user ID mapping.
- Add narrowly scoped resolver only after the schema and authorization contract are reviewed.
- Confirm Owner, central Store Manager, and Department User resolution in an isolated environment.

### Phase C — Module integration
- Wire the main App shell to shared session state.
- Replace localStorage-based `currentRole` authorization decisions with trusted role state.
- Keep localStorage only for non-security preferences or harmless UI state.
- Wire E-Commerce / Store to the same session and role provider.
- Preserve existing Sales module behavior and data access.

### Phase D — Remove legacy access paths
- Remove shared PIN as an authorization gate only after all protected routes are authenticated and backend authorization is tested.
- Remove legacy role/user identity editing only after replacement workflows are accepted.
- Do not delete unrelated local operational data or clear browser storage wholesale.

### Phase E — Verification and release
- Build and lint.
- Run unit tests for role resolution and session transitions.
- Run isolated DB/RLS/RPC tests.
- Run browser E2E and role-based acceptance tests.
- Confirm Sales regression and inventory row preservation.
- Obtain explicit approval before production migrations or deployment.

## 8. Required acceptance matrix

| Scenario | Expected outcome |
|---|---|
| Signed-out visitor | Only sign-in screen; no protected data |
| Valid Owner session | Owner-authorized modules |
| Valid central Store Manager | All department indents visible to central Store Manager |
| Department User | Own department scope only |
| Inactive staff role | Access denied |
| No role assignment | Access denied with actionable message |
| Duplicate role records | Fail closed; admin correction required |
| Role lookup/network failure | Fail closed; no stale cached role |
| Expired session / sign-out | Protected state cleared |
| Browser localStorage role tampering | No change to effective permissions |
| Direct RPC/API request across departments | Denied by backend authorization |
| Existing Sales workflow | No regression |
| Existing inventory | No unintended writes or row loss |

## 9. Decisions and release gates

Recommended default: **magic link**, because the Store module already uses this method. Before coding the provider, confirm:
1. Owner identity for the Owner role.
2. Staff work-email availability and magic-link deliverability.
3. Stable role-to-Auth identity mapping approach after inspecting current schema.
4. Approved isolated environment for Auth/RLS testing.

No production Auth users, invitations, migrations, role assignments, schema changes, or application rewiring are part of this blueprint stage.

## 10. Rollout safety

- PR remains draft and unmerged.
- Do not deploy this architecture based on UI-only tests.
- Do not change or delete existing Sales and inventory workflows.
- Keep the single central Store Manager model.
- Preserve existing production inventory data.
