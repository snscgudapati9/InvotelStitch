# Stage 15L — Owner Staff Email Fix Release Packet

**Status:** Review packet prepared. No migration generated or applied. Production remains unchanged.

## 1. Scope

Correct the case-sensitive email validation defect in the existing private function:

`private.owner_set_department_user(text, uuid, boolean)`

The function already normalizes the input using `lower(trim(coalesce(p_email, '')))`. Its current case-sensitive `!~` operator then rejects the normalized lowercase address because the pattern uses uppercase-only character classes.

The approved minimal code change is limited to the validation expression:

```sql
-- Existing
if v_email !~ '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}$' then

-- Replacement
if v_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$' then
```

Do not alter the Owner check, department validation, duplicate-role protection, role-preservation logic, insert/update behavior, return shape, function attributes, or grants.

## 2. Deployment SQL boundary

When an approved isolated database and repository workspace are available, generate a migration using the installed Supabase CLI workflow. The migration should contain only a `CREATE OR REPLACE FUNCTION private.owner_set_department_user(...)` definition copied from the recovered original migration, with the single regex correction above.

Do not:
- drop or recreate either function;
- modify the public SECURITY INVOKER wrapper;
- change ownership, schema usage, or EXECUTE grants;
- call the staff-assignment RPC as a deployment test;
- create Auth users or role rows.

The original source is `supabase/migrations/20261129_secure_owner_staff_access_rpc.sql`. Use it as the authoritative rollback source if rollback is required.

## 3. Pre-deployment gates

- [ ] Run `supabase migration new <descriptive-name>` in the repository workspace; do not hand-invent a migration timestamp.
- [ ] Confirm the generated migration contains the exact original private function body with only the validation expression changed.
- [ ] Run `supabase/tests/owner_staff_email_regex.sql` against an approved isolated database.
- [ ] Inspect the SQL diff and confirm no wrapper, grants, ownership, role rows, Auth users, or unrelated schema objects are changed.
- [ ] Run Supabase security advisors in the isolated project.
- [ ] Obtain explicit approval before any production migration.

## 4. Post-deployment verification SQL

Run only after an approved isolated deployment (and again after any separately approved production deployment):

```sql
select
  n.nspname as schema_name,
  p.proname as function_name,
  pg_get_userbyid(p.proowner) as owner_name,
  p.prosecdef as security_definer,
  p.proconfig as function_settings,
  p.proacl as function_acl,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_can_execute
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where (n.nspname, p.proname) in (
  ('private', 'owner_set_department_user'),
  ('public', 'owner_set_department_user')
)
order by n.nspname;
```

Expected contract:
- private function owner remains `postgres`, SECURITY DEFINER, empty search_path;
- public wrapper owner remains `postgres`, SECURITY INVOKER, empty search_path;
- `anon_can_execute = false`;
- `authenticated_can_execute = true`.

Also inspect `pg_get_functiondef('private.owner_set_department_user(text,uuid,boolean)'::regprocedure)` and confirm the corrected expression is present.

## 5. Regression coverage

The committed expression-only regression test covers lowercase, mixed-case and uppercase valid addresses, plus missing-`@`, incomplete-domain and blank invalid inputs. It does not exercise the RPC or write application data.

## 6. Rollback

If isolated verification fails, do not promote the migration. If a deployment has already occurred and rollback is explicitly approved, restore the original private function definition from `supabase/migrations/20261129_secure_owner_staff_access_rpc.sql` using `CREATE OR REPLACE FUNCTION`; do not drop/recreate the function or change grants. Re-run the catalog/security verification afterward.

## 7. Execution evidence and limitations

- Original migration source and regression SQL were reviewed from the PR branch.
- Current environment has no Supabase CLI and no local repository checkout; migration generation and SQL test execution are blocked here.
- No approved disposable database/branch is available; no isolated database was created.
- No production SQL write, migration, role assignment, Auth change, or test transaction was performed.
- PR #15 remains draft and unmerged.
