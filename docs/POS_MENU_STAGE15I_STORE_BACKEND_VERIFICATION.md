# Stage 15I — Store Workflow Backend Verification Findings

**Status:** Read-only production SQL inspection and static source review. No database or application changes made.

## 1. Confirmed backend safeguards

The live production function definitions were inspected for the Store workflow:

- `private.review_department_indent` requires an authenticated Owner or active Store Manager, locks the indent row, only reviews `SUBMITTED` indents, requires one approved quantity for every line, rejects quantities above requested quantity, and requires at least one positive approved quantity for acceptance.
- `private.store_mark_indent_ready` checks Store Manager/Owner authorization, accepts only `ACCEPTED` or `PICKING` indents, validates that each line is represented once, rejects quantities above approved quantities, blocks an existing issue, allocates FIFO batches under row locks, records allocations and stock movements, and generates a 30-minute collection PIN.
- `private.department_collect_indent` checks authentication and department assignment (or Owner), rejects expired/consumed/locked PINs, caps wrong attempts at five, and changes the indent to `COLLECTED` without performing another stock deduction.
- `private.store_regenerate_collection_pin` only permits regeneration after expiry or lockout and only while the indent is ready for collection.
- Public RPC wrappers were confirmed not executable by `anon`; authenticated execution is granted for the inspected Owner assignment and indent submission wrappers.

These are source-level safeguards confirmed in the live function definitions. They have not been exercised with role-specific integration tests.

## 2. Confirmed issue — Owner department-staff email validation

The live `private.owner_set_department_user(text, uuid, boolean)` function:
1. Normalizes the supplied staff email using `lower(trim(...))`.
2. Then validates that lowercase value against an uppercase-only regular expression character class: `[A-Z...]`.

A read-only PostgreSQL expression test confirmed:
- lowercase email does not match the uppercase-only pattern;
- lowercase email matches the corresponding lowercase pattern;
- uppercase email matches the uppercase-only pattern.

Because the function lowercases the input before this check, normal lowercase staff email addresses are rejected. This can block the Owner from assigning Department User access.

### Proposed correction for a reviewed migration
Use a case-insensitive regex operator (`~*`) with the intended email pattern, or use a lowercase character class after lowercasing the input. Prefer a dot literal written as `[.]` to avoid backslash-escaping ambiguity. Add tests for lowercase, mixed-case, malformed, and blank addresses.

**No correction was applied to production.** A migration must be prepared and reviewed in the repository, then tested in an approved isolated database before any production application.

## 3. Follow-up tests still required

- Verify every public wrapper's grants and its private function's authorization under anonymous, unknown authenticated, Owner, Store Manager, assigned Department User, unassigned Department User and Cashier sessions.
- Verify one central Store Manager can review/issue indents from every active department.
- Verify a Department User cannot collect another department's indent.
- Exercise partial approval, zero issue on a line, insufficient FIFO stock, concurrent issue attempts, duplicate issue, PIN expiry, five wrong attempts, PIN regeneration and successful one-time collection.
- Verify the existing Sales module, catalogue, 337 inventory rows and purchasing/GRN flows remain intact.

## 4. Release status

- No production data, schema, function, role assignment, or permission changed.
- No migration was applied.
- No test transactions were created in production.
- No browser E2E or isolated database integration tests are claimed.
- Keep PR #15 draft and unmerged until the fix and full regression suite are reviewed.
