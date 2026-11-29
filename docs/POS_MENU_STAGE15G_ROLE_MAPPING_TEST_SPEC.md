# Stage 15G — Trusted Role Mapping and Access-Control Test Specification

**Status:** Design/test specification only. No users, role assignments, schema, policies, or production data changed.  
**PR:** #15 — draft and unmerged  
**Production project:** `oirbxzjgsnbnzociqzqq`

## 1. Purpose and release boundary

Define how verified Supabase Auth identities map to approved InvotelStitch roles, and specify the allow/deny tests required before replacing the current browser-selected role model.

This document does not grant permissions or authorize a cutover. The current application role selector/localStorage and sessionStorage unlock flag remain legacy UI behavior only; they must never authorize protected server/database operations.

## 2. Verified facts and unresolved identities

- The last read-only production audit found zero rows in `auth.users`.
- `public.app_user_roles` is currently email-keyed and contains `user_email`, `app_role`, nullable `department_id`, `is_active`, and timestamps.
- The audit found exactly one active `STORE_MANAGER` assignment.
- The human Owner identity and the human holder of that Store Manager assignment are not verified in the available evidence.
- Do not infer identity from a guessed email, browser role, display name, or user-editable metadata.
- Preserve the existing Store Manager assignment and its current scope/value unchanged until its holder is verified.

## 3. Proposed mapping register (not a live table)

Maintain a controlled provisioning register outside production until the identity model is approved. Suggested columns:

| Field | Requirement |
|---|---|
| staff_name | Verified staff display/legal name |
| verified_work_email | Exact email confirmed out-of-band |
| auth_user_id | UUID returned by trusted Auth administration after account creation |
| app_role | One approved role value |
| department_id | Required only for department-scoped assignments; otherwise null |
| is_active | Explicit Owner-approved activation state |
| approved_by | Verified administrator/Owner identity |
| approved_at | Timestamp of approval |
| identity_verified_at | Timestamp of out-of-band identity verification |
| provisioned_at | Timestamp Auth account/mapping was provisioned |
| revoked_at | Timestamp of revocation, if applicable |
| notes | Non-secret audit notes only |

Never store passwords, access tokens, service-role keys, or recovery secrets in this register. Do not auto-backfill UUIDs by matching email alone.

## 4. Role boundaries — proposed baseline pending Owner confirmation

| Role | Intended scope | Explicit default denials |
|---|---|---|
| Owner | Approved business-wide modules and administration | No identity may receive this role until the actual Owner is verified |
| Manager | Approved operational oversight | Owner-only administration, role provisioning and sensitive approvals unless separately approved |
| Store Manager | Central store, inventory, purchasing/receiving and all department indents | Owner-only administration |
| Chef / Department user | Own department's approved views and indent workflow | Other departments' restricted data, supplier invoice approval, Owner settings |
| Cashier | Approved cashier/POS and sales workflows | Inventory administration, supplier invoice variance approval, GRN posting, role administration |

**Central routing invariant:** all departments' indents route to the same central Store Manager. Do not create a separate Store Manager assignment per department.

The table is a proposed test baseline, not a claim that every module's current permissions already match it. Confirm role names, multi-role behavior, and any exception permissions before implementing policies.

## 5. Multi-role and department resolution decision

Do not assume one user has exactly one role. Before implementation, Owner must decide whether:
- one person may hold multiple roles;
- one person may be assigned to multiple departments;
- permissions are the union of approved assignments or follow a stricter precedence model;
- a user can switch operational context, and how that context is validated server-side.

Until decided, tests must include a user with two assignments and ensure no browser-side role switch can add permissions beyond the trusted assignments.

## 6. Access-control test matrix

Run only in an isolated, approved test environment. Each test must use a real authenticated session for the test identity and verify the database/API response, not only whether a button is visible.

| Test identity / condition | Read expectation | Write/action expectation |
|---|---|---|
| Anonymous visitor | Public sign-in shell only; no protected business rows | Deny all protected writes |
| Authenticated user with no active mapping | No privileged business data | Deny all privileged actions |
| Verified Owner | Business-wide access within approved policy | Owner-only actions allowed; actor recorded |
| Manager | Only explicitly approved operational data | Deny Owner administration and unapproved approvals |
| Central Store Manager | Store/purchase/receipt and all departments' indents | Approved store workflow only; no Owner administration |
| Chef / Department A | Department A scoped data | Department A indent actions only |
| Chef / Department B | Department B scoped data | Department B indent actions only |
| Cashier | Approved POS/sales data | Approved cashier actions only; deny GRN posting and supplier variance approval |
| Deactivated role assignment | No access through that assignment | Deny protected writes after documented revocation SLA |
| Tampered localStorage currentRole | No privilege change | No privilege escalation |
| Tampered sessionStorage unlocked flag | No privilege change | No privilege escalation |
| Edited user_metadata role claim | No privilege change | No privilege escalation |
| Expired/revoked session | No protected access | Deny protected writes |
| User with multiple assignments | Only approved combined scope per the confirmed rule | No permission beyond approved assignments |

### Required negative tests

1. Cashier calls the supplier invoice variance approval RPC directly: denied.
2. Cashier calls goods receipt posting directly: denied.
3. Department A user requests Department B indent rows by changing a client filter/ID: denied.
4. Unknown authenticated user calls any protected table/RPC: denied.
5. Browser changes `currentRole` to Owner: no server-side permission change.
6. Browser edits `user_metadata` to Owner: no server-side permission change.
7. Deactivated mapping attempts a write with an old session: behavior meets the explicitly approved revocation SLA; test token/session freshness.
8. Client attempts direct insert/update/delete on privileged staging or approval tables: denied unless a narrowly scoped server operation authorizes it.

## 7. Audit evidence required for every protected action

For import, activation, approval, posting, role changes, and other sensitive operations, capture at minimum:
- authenticated actor UUID;
- resolved trusted role/assignment;
- action and target record;
- timestamp;
- outcome (allowed/denied);
- source batch/source row where applicable;
- reason/approval note where required.

Do not rely on client-supplied actor IDs or role names.

## 8. Regression gates

The isolated release test must prove:
- all 337 existing inventory records remain unchanged;
- the single central Store Manager routing rule remains intact across all four departments;
- existing Store catalogue and Sales module still work;
- legacy Google Sheets synchronization is not broken during staged authentication rollout;
- no POS menu row is activated merely by preview/import preparation;
- GST and tax-inclusive/exclusive treatment remain explicitly reviewed rather than inferred;
- existing purchasing, goods receipt, FIFO, invoice variance and approval behavior remains intact.

## 9. Evidence format and pass criteria

For each test record:
- test ID, build/commit SHA, environment, timestamp;
- test identity label (avoid exposing passwords/secrets);
- authenticated UUID (test environment only);
- role mapping fixture;
- request/action and target;
- expected result and actual result;
- database/API evidence and relevant audit row;
- PASS/FAIL and defect reference.

Release gate: **all critical allow/deny tests pass**, no cross-department data leakage, no privilege escalation from browser storage or user metadata, and regression checks pass. A UI-only screenshot is not sufficient evidence.

## 10. Required approvals before provisioning or cutover

1. Verify the actual Owner identity and work email.
2. Identify the human holder of the existing active Store Manager assignment without modifying the row.
3. Approve each staff member's exact role and department scope.
4. Decide multi-role/multi-department semantics.
5. Approve an isolated test environment if it incurs cost.
6. Approve the staged authentication cutover plan after isolated tests pass.

## 11. Safety record

- No production SQL or migration executed.
- No Auth account, invitation, password, or email created/sent.
- No role assignment or existing Store Manager row changed.
- No RLS policy, grant, or production business data changed.
- No PR merge or production deployment performed.
