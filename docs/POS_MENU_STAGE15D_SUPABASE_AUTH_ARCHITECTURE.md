# Stage 15D — Supabase Auth Integration Architecture (Design Only)

**Status:** Read-only architecture prepared from current production schema/source inspection.  
**No implementation or migration was applied.**  
**Production project:** `oirbxzjgsnbnzociqzqq` — queried read-only.

## 1. Current verified state

### Existing app
The current React app stores `currentRole` in browser localStorage and an unlock flag in sessionStorage. Module permissions are client-side. The POS staging Owner check is therefore only UI visibility.

### Production Supabase
Read-only queries on 2026-11-29 returned:

- `auth.users`: **0 rows**.
- `public.app_user_roles` columns:
  - `id uuid` primary identifier/default generated UUID
  - `user_email text NOT NULL`
  - `app_role text NOT NULL`
  - `department_id uuid NULL`
  - `is_active boolean NOT NULL DEFAULT true`
  - `created_at timestamptz NOT NULL DEFAULT now()`
- Current role assignment aggregate: **1 active STORE_MANAGER assignment**.
- Current `app_user_roles` policies:
  - `app_user_roles_owner_all`: authenticated users whose JWT email equals `saichandgudapati@gmail.com` can perform all operations.
  - `app_user_roles_self_select`: authenticated users can select rows matching their JWT email.

No production rows were modified.

## 2. Key integration blocker

There are currently no Supabase Auth users to bind to the existing email-based role assignments. Do not create users, change the role table, seed an Owner, or alter RLS automatically as part of this design step.

The existing active Store Manager assignment must be preserved. The application must not assume the existing browser-selected role is a valid role assignment.

## 3. Proposed authentication flow

1. **Auth bootstrap:** initialize the existing Supabase JS client from public Vite environment variables only (project URL + publishable/anon key). Never put a service-role/secret key in the browser.
2. **Session restoration:** let the Supabase client restore its session; subscribe to `onAuthStateChange` and unsubscribe on unmount.
3. **Identity verification:** use `getClaims()` to validate JWT claims for client-side page gating; use `getUser()` where a fresh server-confirmed user record is needed. Do not use localStorage's `currentUser` or `currentRole` as proof of identity.
4. **Role resolution:** after authentication, fetch only the signed-in user's active role assignment from a protected server-side path. Until a role is returned, show a pending/denied state; never default to Owner or Manager.
5. **Authorization:** database RLS and narrowly scoped RPCs must independently enforce access. UI navigation filtering is for usability only.
6. **Sign-out:** call Supabase Auth sign-out, clear the in-memory authenticated role/session state, and ensure protected modules no longer render.
7. **Legacy transition:** keep current localStorage/Google Sheets features intact during the first auth-only phase. Do not silently convert legacy local roles into Supabase identities or migrate business data. Disable privileged POS writes until the new identity/role/RLS path has passed isolated tests.

## 4. Role data model direction

Recommended future direction: bind role assignments to immutable `auth.users.id` (UUID) rather than email as the primary authorization key.

Potential additive migration, subject to separate approval:
- Add nullable `auth_user_id uuid REFERENCES auth.users(id)` to `public.app_user_roles`.
- Backfill only after a human verifies the exact Auth user identity matches the existing role holder.
- Add uniqueness rules that reflect the real role model (do not assume a person can have only one department/role without confirming).
- Keep `user_email` as a display/contact field during transition, not the sole authorization key.
- Add helper functions/policies using `auth.uid()` and a trusted active role row.
- Ensure role assignment writes remain Owner-only.
- Preserve the existing Store Manager assignment and one-Store-Manager-for-all-departments business rule.

No DDL is included or applied in this design document.

## 5. Security rules

- Never authorize using `user_metadata` or a browser-selected role.
- Do not expose service-role/secret keys in Vite `VITE_*` variables.
- RLS policies must check both authenticated identity and the specific role/ownership condition.
- Every `SECURITY DEFINER` function must be in a non-exposed schema, use a fixed safe search_path, validate `auth.uid()`, and have narrow EXECUTE grants.
- Any privileged POS import/approve/activate operation must run through a server-side/RPC authorization path, not client-only conditionals.
- Do not trust email text supplied by the browser. Bind identity using verified JWT subject/claims and trusted database mapping.
- Role changes may not be reflected in an already-issued JWT immediately if custom claims are used; database role lookup or token refresh strategy must be explicit.

## 6. Compatibility plan

**Phase A — Authentication shell only**
- Add Auth client/session provider and sign-in/sign-out UI.
- Do not delete or rewrite existing localStorage/Google Sheets storage functions.
- Do not change Sales, inventory, purchasing, Store catalogue, department indents or payroll workflows.
- Keep existing local app data read/write behaviour unchanged for this phase, while clearly separating it from privileged server authorization.

**Phase B — Role binding**
- Confirm/create Auth users through a controlled admin process.
- Owner verifies each email-to-user identity mapping.
- Add the UUID binding and RLS changes only after review and explicit approval.
- Test Owner, Manager, Store Manager, Department and Cashier permissions in an isolated environment.

**Phase C — POS menu writes**
- Only after Phase B passes: staging import, review, approval, activation, audit trail.
- Default all imported rows inactive.
- No inventory auto-mapping; no unknown GST/tax inference.
- Existing Sales and POS order/payment behaviour require separate regression coverage.

## 7. Required decisions before implementation

1. Confirm the approved sign-in method: email/password or email OTP/magic link.
2. Confirm the initial Auth user list and who is the verified Owner.
3. Confirm whether the existing Store Manager role assignment maps to a specific Auth user; do not guess.
4. Confirm whether staff may have multiple roles/departments.
5. Approve a cost-bearing isolated Supabase branch/environment if required for migration/RLS tests.

## 8. Validation status

Completed:
- Read-only inspection of current app role/PIN implementation.
- Read-only inspection of production `app_user_roles` columns and RLS policies.
- Read-only count of Auth users and role assignments.
- Reviewed current Supabase Auth guidance for React session lifecycle and role metadata security.

Not completed:
- No Auth users created.
- No sign-in method configured.
- No client implementation or environment variables changed.
- No database migration/RLS changes.
- No isolated Auth/RLS tests.
- No production writes or deployments.

## References
- Supabase React Auth quickstart: https://supabase.com/docs/guides/auth/quickstarts/react
- Supabase Auth `onAuthStateChange`: https://supabase.com/docs/reference/javascript/auth-onauthstatechange
- Supabase managing user data / metadata security: https://supabase.com/docs/guides/auth/managing-user-data
- Supabase RBAC/custom claims: https://supabase.com/docs/guides/api/custom-claims-and-role-based-access-control-rbac
