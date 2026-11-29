# Stage 15J — Owner Staff Email Validation Fix Readiness

**Status:** Read-only production verification and repository preparation. No production function, role row, schema, Auth account, or data was changed.

## 1. Exact live function contract captured

Read-only inspection of `private.owner_set_department_user(text, uuid, boolean)` confirmed:

- Identity arguments: `p_email text, p_department_id uuid, p_is_active boolean`
- Returns: `TABLE(user_email text, app_role text, department_id uuid, is_active boolean)`
- Language: `plpgsql`
- Security: `SECURITY DEFINER`
- Function owner: `postgres`
- Function setting: `search_path = ''`
- Execute ACL: `authenticated` only (not `anon` or `PUBLIC`).

The body fully qualifies application tables and uses `auth.uid()` plus the configured Owner JWT email check. It validates active departments, prevents duplicate role rows, refuses to overwrite a non-Department-User role, and only updates or inserts Department User records. A future replacement must preserve these exact checks, result shape, security mode, owner, search path, and execute ACL.

## 2. Regex correction independently verified

The function lowercases and trims the input before validation. The existing uppercase-only character class therefore rejects normal lowercase addresses.

The proposed expression for the normalized value is:

```sql
v_email !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+[.][A-Z]{2,}$'
```

A read-only SQL expression test returned:

| Test input | Existing pattern | Proposed case-insensitive pattern |
|---|---:|---:|
| `staff@example.com` | Reject | Accept |
| `Staff.Name+Ops@Example.COM` | Reject | Accept |
| `STAFF@EXAMPLE.COM` | Accept | Accept |
| `staff.example.com` | Reject | Reject |
| `staff@` | Reject | Reject |
| blank | Reject | Reject |

This verifies the regex expression only. It does not execute the role-assignment function or write role data.

## 3. Migration provenance / tooling gate

The live migration history contains `20261129105432_secure_owner_staff_access_rpc` as the migration that introduced the relevant secure Owner staff-access RPC stage. The latest recorded production migration at inspection time was `20261129111120_purchase_order_receipt_line_uniqueness_stage7`.

The PR branch's changed-file inventory contains no `supabase/migrations/` files, and the repository's migration directory could not be read through the available GitHub file interface. The installed Supabase workflow requires creating a migration with `supabase migration new <name>` before committing it. A Supabase CLI execution environment is not available in this workflow, so no migration filename was invented and no SQL migration was added outside the prescribed CLI process.

**Next implementation gate:** recover/inspect the original `secure_owner_staff_access_rpc` migration from the repository or the team's migration source, then use the Supabase CLI to create the next migration with the required timestamp/name. Apply the minimal regex-only change while preserving the complete function contract above. Test it in an approved isolated database before any production application.

## 4. Safety and release status

- Production was queried read-only only.
- No function replacement or migration was applied.
- No Auth users or role assignments were created or changed.
- No production test transaction was created.
- PR #15 remains draft and unmerged.
- No integration test, browser test, build, or deployment is claimed.
