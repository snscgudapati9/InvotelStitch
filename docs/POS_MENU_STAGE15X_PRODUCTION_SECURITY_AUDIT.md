# InvotelStitch Stage 15X — Production Security Audit (Read-only)

Date: 2026-11-29
Project: `oirbxzjgsnbnzociqzqq`
Scope: Supabase production metadata inspection only. No schema, policy, role, Auth user, or business data was changed.

## Results observed

- Supabase Security Advisor: zero lints returned at audit time.
- Supabase Health Advisor: zero lints returned at audit time.
- All 34 inspected tables in the `public` schema have Row Level Security enabled.
- Both inspected public views (`inventory_stock_reconciliation`, `pos_daily_sales_summary`) have `security_invoker=true`; `anon` has no SELECT privilege on either view. `authenticated` has SELECT privilege, so underlying table policies remain essential.
- No inspected public function is marked `SECURITY DEFINER`.
- Three functions with `anon` EXECUTE privilege are trigger-returning functions, and catalog inspection confirms they are attached as triggers to `items`, `pos_orders`, and `vendor_payments`, respectively. Their trigger attachment is not proof of an exploitable RPC; retain this as a privilege-hardening review item and verify direct RPC behavior in an isolated test environment before changing grants.
- The current PR #15 head was reported by Vercel as successful during this audit. This is a deployment check, not proof of complete security or end-to-end correctness.

## Not yet proven — release blockers

1. Review every authenticated-callable business RPC body for role checks, object-level authorization, department boundaries, input validation, and safe state transitions.
2. Review every table policy including both USING and WITH CHECK for INSERT/UPDATE/DELETE, especially ownership/department boundaries and central Store Manager access.
3. Verify grants on tables, sequences, views, and functions against least privilege.
4. Execute negative tests with distinct Owner, central Store Manager, Department User, unassigned, and anonymous identities in a disposable/staging environment. No production test transactions.
5. Verify Auth lifecycle (invalid credentials, password recovery, token refresh, logout/revocation, disabled account, stale role) with approved test identities.
6. Run build, automated tests, RLS integration tests, and browser acceptance tests; preserve existing Sales, Store workflow, and all current inventory rows.
7. Confirm no secrets/service-role key are bundled into browser assets and verify dependency/lockfile security.

## Release decision

**NOT APPROVED FOR PRODUCTION RELEASE.** This is a partial metadata audit with positive configuration observations, not a completed penetration test or full authorization audit. Keep PR #15 draft and unmerged. Do not alter production grants/policies or create Auth users as part of this stage.

## Next safe stage

Complete static review of the SQL definitions and policies for every business RPC, then convert findings into staging-only negative test cases. Any proposed production change requires explicit approval and a reviewed migration.
