# InvotelStitch Stage 15Y — RLS and RPC Static Review

Date: 2026-11-29
Project: `oirbxzjgsnbnzociqzqq`
Method: Read-only PostgreSQL catalog and function-definition review. No production data, grants, policies, roles, or schema were changed.

## Verified observations

- Reviewed 64 policies in the `public` schema.
- Static policy scan found 0 unconditional `true` predicates, 0 UPDATE policies missing `WITH CHECK`, and 0 ALL policies missing either `USING` or `WITH CHECK`.
- Public tables have no direct `anon` SELECT/INSERT/UPDATE/DELETE grants in the inspected table set. Authenticated has table privileges on many objects; effective access depends on the policies.
- Public RPC wrappers inspected are executable by `authenticated`, not `anon`, with the exception of trigger functions (not ordinary RPC entry points).
- The `private` schema denies schema USAGE to `anon` and grants it to `authenticated`. Several private helper functions show `anon` EXECUTE privilege in the catalog, but anonymous callers lack schema USAGE; this should still be hardened/verified in staging rather than treated as exploitable from the catalog result alone.
- The `app_has_role(text)` helper resolves active roles from `app_user_roles` using the authenticated JWT email.
- Department-user helper resolves one active department assignment for the authenticated email. Store Manager indent access is checked through an active STORE_MANAGER role, with Owner email bypass.
- Private `SECURITY DEFINER` functions exist for business operations. Their bodies include explicit role/Owner checks in the inspected examples (e.g. stock-count approval, POS FIFO consumption, goods receipt creation, indent review/issue, purchase-order transitions). This is not a complete proof that every path is correct.
- Owner authorization is hard-coded to `saichandgudapati@gmail.com` in policies and function bodies. The real human Owner identity has not been independently confirmed; this remains a governance/release blocker.

## Items requiring follow-up

1. Verify all private helper function EXECUTE grants are least-privilege; revoke anonymous EXECUTE from private helpers where not required, after staging regression tests.
2. Verify every SECURITY DEFINER function's authorization check, fixed search_path, input validation, and transaction behavior, including wrappers and overloads.
3. Resolve Owner identity and replace email-literal authorization with a confirmed, maintainable trusted mapping only after approval.
4. Validate role semantics and ensure there is exactly one central Store Manager assignment for all department indents; no per-department Store Manager routing.
5. Run real RLS negative tests in isolated staging using separate identities: anonymous, unassigned, Department User A/B, central Store Manager, and Owner. Test cross-department reads/writes, role escalation, forged JWT/user metadata, forged requester email, unauthorized status transitions, and unauthorized financial/inventory mutations.
6. Test POS order ownership, payment total matching, duplicate stock consumption prevention, FIFO shortage rollback, vendor payment over-allocation, goods receipt/PO linkage, and stock count approval.
7. Confirm Auth user/role mapping and actual sign-in lifecycle in staging. Production Auth user creation is not part of this audit.

## Release decision

**NOT APPROVED FOR PRODUCTION RELEASE.** Static checks are encouraging but do not prove effective RLS behavior or prevent business-logic abuse. No staging identity-based tests were executed because no approved test accounts or isolated staging environment were available in this execution.

Keep PR #15 draft and unmerged. No production grant/policy changes are proposed or applied. Preserve Sales, Store workflows, and all existing inventory.

## Next stage

Stage 15Z: prepare executable staging-only negative test scripts and map each test to the exact table policy/RPC. Run only after an isolated staging environment and test identities are approved.
