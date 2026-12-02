# Stage 15F — Staff Provisioning and Trusted Role-Binding Runbook

**Status:** Preparation only. No Auth users, invitations, passwords, role rows, schema, or policies were changed.
**Target:** InvotelStitch / Tanah Kitchen & Bar
**Production project:** `oirbxzjgsnbnzociqzqq`

## 1. Verified starting point

- Supabase Auth currently has 0 users (read-only audit).
- `public.app_user_roles` currently uses `user_email` as its identity field.
- Exactly one active `STORE_MANAGER` assignment was present in the audit.
- The existing app's browser-selected `currentRole` is not a trusted identity or authorization source.
- The Owner identity and the human holder of the current Store Manager assignment have not yet been verified.

The existing role row must remain unchanged until its holder is confirmed. Do not infer its owner from a name, browser storage, or a guessed email.

## 2. Provisioning principles

1. An administrator creates/invites staff accounts through Supabase Auth administration; public self-sign-up remains disabled.
2. Verify the staff member's work email and identity out-of-band before invitation.
3. Staff sign in; the application obtains the authenticated user UUID from the verified Supabase session.
4. A trusted role mapping binds that UUID to one or more approved role assignments.
5. A user with no active mapping receives no privileged role and cannot access protected modules or writes.
6. The browser never chooses or edits its own role. `localStorage.currentRole`, `sessionStorage.unlocked`, and `user_metadata` are not authorization inputs.
7. Every protected database operation independently checks authorization through RLS or a narrowly scoped RPC.
8. Revocation disables the trusted role assignment; session/token refresh and immediate revocation expectations must be tested.

## 3. Role mapping — proposed operational matrix

| Role | Intended access boundary | Notes |
|---|---|---|
| Owner | All approved business modules and owner-only administration | Only after Owner identity is explicitly verified |
| Manager | Operational modules, excluding Owner-only settings and controls | Existing application module permissions must be reviewed against server policies |
| Store Manager | Central store, purchase/receipt, inventory and all department indents | One central Store Manager serves all departments; do not create a Store Manager per department |
| Chef / Department user | Own department indent and approved operational views | Department scope must be enforced server-side |
| Cashier | Sales/POS cashier workflows only | No supplier invoice approval, inventory administration or Owner settings by default |

This is a proposed authorization baseline, not a grant of access. The current business role model must be confirmed before implementation. If one person can hold multiple roles or departments, retain separate role-assignment rows and define deterministic permission union/precedence before enabling access.

## 4. Additive database design — proposal only

Potential migration, subject to isolated testing and explicit production approval:

- Add nullable `auth_user_id uuid REFERENCES auth.users(id)` to `public.app_user_roles`.
- Keep existing `user_email` during transition for display and reconciliation.
- Do not auto-backfill from email alone. Backfill only after an administrator verifies that the Auth UUID belongs to the person holding that exact existing assignment.
- Preserve the existing active Store Manager row and its `department_id` value exactly.
- Do not add a unique constraint that assumes one role per person. Confirm whether multiple role/department assignments are valid first.
- Make role assignment changes Owner-only through trusted server-side authorization.
- Build RLS predicates around `auth.uid()` and active trusted assignment rows, not browser-supplied email or metadata.
- Any helper function that must bypass RLS should be narrowly scoped, placed in a non-exposed schema, use a fixed safe `search_path`, validate `auth.uid()`, and have narrow execute grants. Prefer invoker rights where possible.
- Never put a service-role/secret key in the React app or any `VITE_*` variable.

No SQL migration is included in this stage.

## 5. Controlled account provisioning checklist

For each staff account, an administrator must verify and record:

- Legal/preferred staff name and active work email.
- Person's identity and employment status.
- Exact role(s) approved by Owner.
- Department scope, if applicable.
- Whether the account is allowed to approve, post, edit, export, or only view.
- Who approved the assignment and when.
- Auth UUID returned by the trusted Auth administration process.
- Successful first sign-in and successful sign-out.
- Role resolution result and denied-access checks.

Do not collect passwords in this runbook or send passwords through chat. Use the provider's secure invitation/reset flow.

## 6. Test matrix required before cutover

- Unknown authenticated user: no role, no privileged data/actions.
- Existing Store Manager mapping: all department indents reach the same central Store Manager.
- Chef/department user: can act only within approved department scope.
- Cashier: can use approved cashier functions but cannot approve supplier invoice variance or post goods receipts.
- Manager: only approved operational permissions.
- Owner: owner-only controls work only for the verified Owner identity.
- Tampered localStorage role / sessionStorage unlock flag: no privilege escalation.
- Edited `user_metadata`: no privilege escalation.
- Role deactivation/revocation: access is denied according to the documented revocation SLA.
- Expired/revoked session, sign-out and account recovery.
- Regression: existing item master, all 337 live inventory items, Store catalogue, purchase/receipt flow, existing Sales module and Google Sheets sync remain intact.

These tests require an isolated database/auth environment. Do not create a cost-bearing Supabase branch without Owner approval.

## 7. Decisions needed from Owner before any account provisioning

1. Verify the initial Owner identity and exact work email.
2. Confirm which person owns the existing active Store Manager assignment.
3. Supply/approve the initial staff email list and each person's role/department.
4. Confirm whether staff may hold multiple roles or departments.
5. Approve an isolated Supabase test environment if it incurs cost.

## 8. Safety record

- No Auth user/invitation/password created.
- No email sent.
- No role row inserted, updated, or deleted.
- No production DDL, RLS or grants changed.
- No business data changed.
- Existing PIN/login, Google Sheets sync and application modules unchanged.
- No PR merge or production deployment.
