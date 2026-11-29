# Stage 15K — Owner Staff Email Fix: Source Recovery and Regression Test

**Status:** Original migration recovered; exact minimal fix prepared for review. No migration has been applied or created. Production remains unchanged.

## 1. Original migration recovered

Recovered the source file from the PR branch:

`supabase/migrations/20261129_secure_owner_staff_access_rpc.sql`

It defines:
- `private.owner_set_department_user(text, uuid, boolean)` as PL/pgSQL SECURITY DEFINER with empty search_path.
- A public SQL SECURITY INVOKER wrapper that delegates to the private function.
- Explicit revocation from PUBLIC and anon and execution grants to authenticated.

The exact bug is in the private function's email validation after `v_email` has already been normalized with `lower(trim(...))`.

## 2. Minimal correction prepared

Original:

```sql
if v_email !~ '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$' then
```

Proposed:

```sql
if v_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$' then
```

Only the regex operator and literal-dot spelling change. The normalized input, Owner identity check, department validation, duplicate-role guard, non-Department-User overwrite protection, insert/update behavior and return shape must remain identical.

## 3. Security contract verified against live production

Read-only inspection confirmed both functions:
- Owner: `postgres`
- Empty function search_path
- Private function: SECURITY DEFINER
- Public wrapper: SECURITY INVOKER
- EXECUTE: authenticated only; anon and PUBLIC denied.

The replacement must target only the private function body. PostgreSQL `CREATE OR REPLACE FUNCTION` preserves existing function ownership and privileges; do not drop/recreate either function and do not broaden grants. Recheck the live catalog after isolated deployment.

## 4. Regression test added

Added `supabase/tests/owner_staff_email_regex.sql`. It runs expression-only assertions for:
- lowercase address — accept
- mixed-case address — accept
- uppercase address — accept
- missing @ — reject
- incomplete domain — reject
- blank value — reject

It does not call the role assignment RPC, insert staff rows, create Auth users or change permissions.

## 5. Migration generation gate

The original migration source is now available. However, the installed Supabase workflow requires a new migration to be generated with `supabase migration new <descriptive-name>`. The Supabase CLI is not installed in this execution environment, and no local repository checkout is available. Therefore no timestamp was fabricated and the proposed function replacement was not placed in the migration directory.

Next required step: run the documented Supabase CLI command in the repository workspace, add only the private-function replacement, run the expression regression test and inspect the migration diff. Test on an approved isolated database before considering production application.

## 6. Safety

- No production SQL writes, migrations, role assignments or Auth changes.
- No production test transactions.
- Existing Store Manager routing, inventory and Sales module untouched.
- PR #15 remains draft and unmerged.
