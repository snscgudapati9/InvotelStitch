# Stage 15P — Staff Role Semantics and Provisioning Contract

## Purpose
Convert the Stage 15O production schema findings into an implementation contract before shared authentication code is wired. This is a source/schema review and documentation stage only.

## Source review findings

### Current staff access UI
`src/StaffAccessManagement.jsx`:
- Determines Owner status with a client-side comparison against the configured Owner email.
- Lists only `DEPARTMENT_USER` records.
- Assigns a staff email to one selected department through `owner_set_department_user`.
- Activates/deactivates that Department User record through the same RPC.
- Explicitly does not create Auth accounts or send invitations.
- UI copy states each staff email is assigned to one department.

### Current assignment RPC
`private.owner_set_department_user`:
- Requires authenticated JWT email to match the configured Owner email.
- Validates an active department.
- Counts all role rows for the normalized email.
- Rejects more than one existing role row.
- Rejects an existing non-DEPARTMENT_USER role rather than adding a second role.
- Updates the single Department User row or inserts one.
- Existing email regex defect remains: it lowercases the address and then uses a case-sensitive uppercase-only regex. Stage 15K documents the minimal correction; it has not been applied.

### Production table semantics
- Unique key is `(user_email, app_role, department_id)`.
- `department_id` is nullable. PostgreSQL ordinary UNIQUE constraints treat NULL values as distinct, so the constraint alone does not guarantee one row per email/role when department_id is NULL.
- Current assignment RPC adds a stricter business rule by rejecting more than one role row for the same email.
- The table role CHECK permits OWNER, PURCHASING_MANAGER, STORE_MANAGER, DEPARTMENT_USER, but current Staff Access UI only manages DEPARTMENT_USER.
- Production currently reports one active STORE_MANAGER row; its human holder is not verified in this audit.

## Stage 15P decision contract

### Safe initial-release assumption (proposal, not approval)
1. One Auth identity maps to one application role in the first release.
2. A Department User maps to exactly one active department.
3. One central Store Manager serves every department; never create department-specific Store Manager accounts.
4. Owner and Purchasing Manager assignments remain separate explicit administrative decisions; do not infer them from email domain or frontend state.
5. Unknown, inactive, duplicate, or mismatched identity/role state fails closed.

This is the simplest behavior compatible with the current Staff Access UI and RPC. It is not yet an approved business policy.

### If multi-role or multi-department access is required
Do not reuse the current single-row assignment RPC unchanged. First define:
- whether one person can hold more than one application role;
- whether one Department User can serve more than one department;
- whether a user can be both Store Manager and another role;
- how the UI presents and revokes each role assignment independently;
- how duplicate/overlapping assignments are detected and resolved.

Then design explicit per-assignment identity rows and unique indexes that correctly handle nullable department IDs. Do not rely on the current nullable composite unique constraint to enforce these rules.

## Proposed implementation sequence (blocked pending confirmation)
1. Confirm the verified Owner identity and verify the person who holds the current central Store Manager assignment.
2. Confirm the initial approved staff email list and the one-role/one-department assumption (or provide the intended multi-role rules).
3. Confirm magic-link sign-in and staff access to work email; validate redirect and email delivery in an isolated environment.
4. In an isolated database, design additive `auth_user_id` mapping while preserving `user_email`; backfill only against verified Auth user IDs.
5. Replace email-only authorization checks with stable `auth.uid()`-bound role resolution in a reviewed sequence. Preserve narrow RLS/RPC grants and fail-closed behavior.
6. Build one shared session provider; remove duplicate E-Commerce session handling and localStorage role authorization only after backend and browser tests pass.
7. Run role matrix, cross-department denial, sign-out/expiry, tampering, Sales regression, and inventory-preservation tests.
8. Obtain explicit approval before production migration, Auth provisioning, or deployment.

## Explicit non-actions
- No production schema, data, policy, function, role assignment, or Auth user changed.
- No migration generated or applied.
- No invitations or emails sent.
- No app code rewired.
- No Store Manager identity inferred.
- No Sales or inventory workflow modified.

## Release status
PR remains draft and unmerged. Vercel status is reported separately against the latest commit and is not a substitute for functional tests.
