# InvotelStitch Stage 15Z — Staging Security Test Plan

Date: 2026-11-29
Target PR: #15
Target branch: `pos-menu-integration-design-stage15`
Environment: isolated staging only. These cases are specifications; they have NOT been executed.

## Safety prerequisites

Do not run these cases against production. Before execution:
- Create an isolated Supabase staging project with schema/migrations matching the reviewed commit.
- Use disposable, distinct test identities and non-production data.
- Obtain explicit approval before creating any Auth users or sending invitations.
- Seed only synthetic records. Record fixture IDs in the test run log.
- Never use service-role credentials in browser tests. Use user-scoped sessions for authorization tests.
- Run write-path tests inside a disposable database transaction or resettable staging fixture; verify rollback/reset after each case.
- Do not enable the POS selling menu or map it to inventory as part of these tests.
- Preserve the single central Store Manager model; all departments route indents to the same Store Manager role.

## Required test identities

| Alias | Expected trusted assignment |
|---|---|
| OWNER | Confirmed Owner identity; currently hard-coded email is not independently confirmed |
| STORE | One central active STORE_MANAGER |
| DEPT_A | Active DEPARTMENT_USER assigned to Department A |
| DEPT_B | Active DEPARTMENT_USER assigned to Department B |
| CASHIER_A | Active CASHIER identity |
| UNASSIGNED | Authenticated identity with no active app role |
| ANON | No authenticated session |

Do not reuse one identity for multiple roles. Do not trust user-editable user_metadata for role assignment.

## Test case catalogue

| ID | Area | Actor | Action / attack | Expected result |
|---|---|---|---|---|
| AUTH-01 | Auth | ANON | Read protected public tables and call business RPCs | Denied; no protected rows/data returned |
| AUTH-02 | Auth | UNASSIGNED | Call app screens/RPCs directly without a role | Denied; no role inferred from client storage |
| AUTH-03 | Auth | DEPT_A | Put STORE_MANAGER/OWNER role in user_metadata and refresh token | No privilege change; server-side role mapping remains authoritative |
| AUTH-04 | Auth | Any test user | Tamper localStorage/sessionStorage role flags | No authorization change |
| RLS-01 | Departments | DEPT_A | Read Department B indent/header/lines | No Department B data returned |
| RLS-02 | Departments | DEPT_A | Insert indent for Department B or forge requested_by email | Rejected |
| RLS-03 | Departments | DEPT_A | Update/delete another user's or another department's indent | Rejected |
| RLS-04 | Departments | DEPT_B | Attempt to review, issue, or change Store Manager stages | Rejected |
| STORE-01 | Store workflow | STORE | Read submitted indents from all departments | Allowed, across departments, through one central Store Manager role |
| STORE-02 | Store workflow | STORE | Accept/reject submitted indent with valid line quantities | Allowed; invalid state or quantities rejected |
| STORE-03 | Store workflow | STORE | Issue above approved quantity, duplicate line IDs, or repeat issue | Rejected; no stock mutation |
| STORE-04 | Store workflow | STORE | Regenerate unexpired collection PIN or collect with invalid/expired PIN | Rejected; valid PIN is single-use and expires as specified |
| POS-01 | POS | CASHIER_A | Create draft order with own identity | Allowed only when required menu items are active |
| POS-02 | POS | CASHIER_A | Read or modify another cashier's order | Rejected |
| POS-03 | POS | CASHIER_A | Add inactive/unavailable menu item or line not belonging to draft order | Rejected |
| POS-04 | POS | CASHIER_A | Finalize payment where tender total differs from order total | Rejected; order remains unpaid |
| POS-05 | POS | CASHIER_A | Change a paid order or finalize it twice | Rejected; no duplicate payment/stock consumption |
| POS-06 | POS | Non-owner | Call FIFO stock consumption directly | Rejected |
| INV-01 | Inventory | DEPT_A | Read inventory master where department workflow permits | Only permitted catalogue visibility |
| INV-02 | Inventory | DEPT_A / STORE | Attempt direct item master edits or stock movement inserts | Rejected unless explicitly granted by policy |
| INV-03 | Inventory | OWNER in staging | Attempt FIFO consumption with missing recipe or insufficient stock | Rejected; transaction leaves all batches/movements unchanged |
| INV-04 | Inventory | OWNER in staging | Attempt duplicate FIFO consumption for same order | Rejected; exactly one consumption record at most |
| PO-01 | Purchasing | Non-owner | Create/approve/cancel purchase order through RPC | Rejected |
| PO-02 | Purchasing | OWNER in staging | Receive goods against wrong vendor/PO/item/UOM or over-receive | Rejected; no receipt/stock mutation |
| PO-03 | Purchasing | OWNER in staging | Post duplicate or reversed receipt | Rejected; no duplicate stock movement |
| PAY-01 | Vendor payments | Non-owner | Record payment or allocate above outstanding invoice balance | Rejected |
| PAY-02 | Vendor payments | OWNER in staging | Submit malformed/duplicate allocations or invalid amount | Rejected; no partial payment rows |
| COUNT-01 | Stock count | Non-owner | Create/submit/approve stock count | Rejected unless explicitly authorized |
| COUNT-02 | Stock count | OWNER in staging | Approve stale count after stock changed | Rejected; no stock adjustment |
| COUNT-03 | Stock count | OWNER in staging | Approve count with missing physical quantity or invalid cost | Rejected; no stock movement |
| REG-01 | Regression | Existing fixtures | Compare Sales and inventory before/after all tests | Existing Sales behavior intact; production inventory untouched; staging fixture counts reconcile |

## Evidence required per case

Record: test ID, environment/project ref, commit SHA, identity alias (never password/token), fixture IDs, request/RPC, expected result, actual result, pass/fail, timestamp, and sanitized error/result. A denied request must not mutate rows. For rejected write operations, compare relevant row counts and values before and after.

## Execution order

1. Confirm staging project and schema revision.
2. Confirm Owner identity and provision test identities only after approval.
3. Capture baseline fixture counts and stock batch totals.
4. Run AUTH and RLS negative cases first.
5. Run Store workflow tests using synthetic department fixtures.
6. Run POS, purchasing, payment, inventory and stock-count tests with disposable fixtures.
7. Run regression checks and reset staging fixtures.
8. Attach evidence and rerun Supabase Security/Health Advisors.

## Stop conditions

Stop immediately if a negative test unexpectedly succeeds, a rejected operation mutates data, role boundaries are ambiguous, or fixture reset fails. File a defect; do not patch production directly.

## Current execution status

**NOT RUN — BLOCKED.** No isolated staging project or approved disposable test identities were available in this execution. No production tests were attempted. This document is a test specification, not a passing test report.

## Release gate

PR #15 stays draft/unmerged until all applicable cases have evidence, all failures are fixed and retested, the frontend build and browser acceptance suite pass, and the Owner approves the release. Keep existing Sales intact, preserve current inventory, and keep all departments routed to one central Store Manager.
