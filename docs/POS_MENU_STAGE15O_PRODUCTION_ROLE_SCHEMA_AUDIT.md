# Stage 15O — Production Role Schema and Auth Identity Binding Audit

## Scope
Read-only audit of the current production `public.app_user_roles` schema, constraints, indexes, RLS policies, role-related SQL functions, Auth user count, and current PR head. No production writes or code rewiring.

## Evidence captured
- PR #15 head at audit start: `c31af6f344ac5e8f15e5131f893ea6b7f67b9974`; open, draft, unmerged.
- `public.app_user_roles` columns: `id uuid`, `user_email text NOT NULL`, `app_role text NOT NULL`, `department_id uuid NULL`, `is_active boolean NOT NULL DEFAULT true`, `created_at timestamptz NOT NULL DEFAULT now()`.
- There is no `user_id` or `auth_user_id` column. Current authorization identity is email-based.
- Constraints: primary key on `id`; role check permits OWNER, PURCHASING_MANAGER, STORE_MANAGER, DEPARTMENT_USER; department FK uses ON DELETE RESTRICT; unique key is `(user_email, app_role, department_id)`.
- Indexes: primary key, unique role tuple, and `department_id` index.
- RLS is enabled on `app_user_roles` (not FORCE RLS). Policies: authenticated Owner ALL policy compares JWT email to the configured Owner email; authenticated self-select policy compares lowercased `user_email` to JWT email.
- Current production role count: exactly one active STORE_MANAGER assignment. No other role rows were returned by the aggregate.
- Current production `auth.users` count: 0.
- `private.current_department_id()` resolves DEPARTMENT_USER by matching JWT email to `app_user_roles.user_email`, requiring authenticated UID, active role, and non-null department.
- `public.app_has_role(text)` checks active roles by JWT email.
- `public.get_my_department_id()` delegates to `private.current_department_id()`.
- The existing `owner_set_department_user` private/public RPCs remain email-keyed. The private function's email regex defect remains documented in Stage 15K; this audit did not change it.
- Current E-Commerce frontend signs in with Supabase OTP using `shouldCreateUser:false`, then queries `app_user_roles` by the signed-in email. Owner bypass is a hardcoded email comparison in the client; backend security remains separately enforced by database policies/RPCs.

## Architecture consequence
A direct migration to UUID-only role lookup is not safe yet. There are no Auth users to map and the current role assignment is email-keyed. Do not backfill a UUID, rename/drop `user_email`, or replace existing email-based policies/functions until the real staff identities have been provisioned and verified.

## Recommended non-destructive target
1. Preserve `user_email` during the transition.
2. After Owner approval and controlled Auth provisioning, introduce a nullable `auth_user_id uuid` referencing `auth.users(id)` (or a dedicated verified identity map if multi-role/multi-department identity semantics require it).
3. Backfill only by exact verified Auth identity; never infer a match solely from a typed email or an unverified invitation.
4. Add a uniqueness rule for non-null Auth identity plus role/department only after the Owner confirms whether a staff member may hold multiple roles or departments. The current nullable department and unique tuple semantics require careful treatment.
5. Update role resolution and RLS/RPC checks to use `auth.uid()` as the stable identity, with a controlled email transition/fallback only for explicitly approved migration stages.
6. Keep one central STORE_MANAGER assignment for all department indents; do not create department-specific Store Manager routing.
7. Validate Owner authorization independently; do not treat the current client-side Owner email constant as sufficient authorization.
8. Remove email fallback and retire legacy policies only after isolated DB/RLS tests and production rollout approval.

## Frontend integration note
The current `ECommerceModule.jsx` owns its own Supabase session listener and role query; `App.jsx` still has a separate legacy localStorage role/PIN model. A shared session provider should not be wired in until the identity mapping and approved sign-in method are decided. Existing Sales and inventory behavior must remain unchanged.

## Release and safety status
- No schema, policy, function, role assignment, Auth user, or production data changed.
- No migration generated or applied.
- No Auth invitation or account created.
- No isolated DB/RLS tests or browser E2E tests run.
- Current Vercel commit status was `success` for the audited PR head. This is not proof of runtime acceptance or full workflow correctness.
- PR remains draft and unmerged.

## Decisions still required before implementation
- Confirm verified Owner identity and the human holder of the current STORE_MANAGER assignment.
- Confirm whether staff may hold multiple roles and/or departments.
- Confirm initial staff Auth user list and sign-in method (magic link remains the documented recommendation, not an approved decision).
- Approve an isolated test environment if needed.
