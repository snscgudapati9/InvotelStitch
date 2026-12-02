# Stage 15B — POS Menu Test Readiness Matrix

**Status:** Test plan prepared; execution against a disposable database is blocked pending an approved test environment.  
**Target branch:** `pos-menu-integration-design-stage15`  
**Production safety:** No production SQL, schema changes, imports, activations, or data writes are authorized by this document.

## 1. Environment gate

The linked Supabase project is the live production project. It currently has no development branches. Creating a Supabase development branch can incur hourly compute and other usage charges, so no branch was created.

Before database integration tests:
- Obtain explicit approval for any cost-bearing disposable environment.
- Use a fresh isolated database with no production data.
- Apply proposed migrations only to that isolated database.
- Never copy production credentials or service-role keys into browser tests.
- Keep production project `oirbxzjgsnbnzociqzqq` read-only.

## 2. Source fixture invariants

The validated staging fixture must continue to satisfy these exact checks:
- 304 distinct source rows.
- 420 sellable rows after variation expansion.
- 222 variation rows and 198 base/no-variation rows.
- 251 `READY_FOR_OWNER_REVIEW`.
- 165 `REVIEW_GST`.
- 3 `OPEN_PRICE_ENTRY_REQUIRED`.
- 1 `BLOCKED_UNPRICED`.
- 166 prepared rows with missing GST.
- 420 rows with tax-inclusive/exclusive treatment unresolved.
- 420 rows inactive and `PREPARE_ONLY`.
- No blank `menu_display_name`.
- 3 open-price labels: Open Food, Open Liquer, Open Beverage.
- 1 zero-price variation: Budweiser 500ml – BUCKET.

A test run must fail if the fixture differs unless a new source file is deliberately reviewed and the expected counts are updated with evidence.

## 3. Database/RLS test matrix (isolated environment only)

| ID | Scenario | Expected result |
|---|---|---|
| DB-01 | Anonymous user attempts to read private import staging rows | Denied |
| DB-02 | Authenticated non-Owner attempts import | Denied server-side; no rows inserted |
| DB-03 | Manager attempts approval or activation | Denied server-side; no state change |
| DB-04 | Department user attempts approval or activation | Denied server-side; no state change |
| DB-05 | Store Manager attempts approval or activation | Denied server-side; no state change |
| DB-06 | Verified Owner previews/imports after explicit confirmation | Allowed only through authorized server-side path |
| DB-07 | Same batch uploaded twice | Idempotent; no duplicate sellable rows |
| DB-08 | One source row expands to multiple variations | Every variation retains batch, source-row and parent lineage |
| DB-09 | Blank GST supplied | Remains unresolved; never coerced to 0 |
| DB-10 | Tax inclusive/exclusive status missing | Remains unresolved; never inferred from defaults |
| DB-11 | Open-price item imported | Remains inactive until approved cashier policy exists |
| DB-12 | Zero-priced Budweiser bucket variation imported | Blocked; cannot activate |
| DB-13 | Unreviewed row activation attempted | Rejected |
| DB-14 | Duplicate inventory mapping attempted | Rejected or held for explicit mapping review; do not bypass current UNIQUE(item_id) rule |
| DB-15 | Import batch rollback | Batch changes roll back; existing inventory untouched |
| DB-16 | Audit metadata inspected | Actor, timestamp, source batch and source row are recorded for each approval/import action |

## 4. UI and regression test matrix

| ID | Scenario | Expected result |
|---|---|---|
| UI-01 | Owner opens POS Menu Staging | Local CSV preview is visible |
| UI-02 | Non-Owner opens POS Menu Staging | Preview is hidden; this UI check is not treated as authorization |
| UI-03 | Select the exact 420-row staging CSV | 420 rows load; counters match fixture invariants |
| UI-04 | Filter GST missing | 166 rows |
| UI-05 | Filter tax unconfirmed | 420 rows |
| UI-06 | Filter open price | 3 rows |
| UI-07 | Filter blocked/zero price | 1 row |
| UI-08 | Filter active flags | 0 rows |
| UI-09 | Search by source row, item name and variation | Matching rows only; source lineage remains visible |
| UI-10 | Select a non-CSV file or empty CSV | Clear validation error; no crash |
| REG-01 | Existing Sales module | Existing navigation and behaviour unchanged |
| REG-02 | Internal ECommerce/store catalogue | Existing catalogue and indent behaviour unchanged |
| REG-03 | Department indent workflow | All departments still route to the single Store Manager |
| REG-04 | Existing inventory master | All 337 existing item records remain unchanged |

## 5. Required automated assertions

At minimum, add tests for:
1. CSV parser field mapping against the exact staging headers.
2. Counter and filter results listed above.
3. Source-row and variation lineage uniqueness.
4. Server-side authorization for every write RPC/endpoint.
5. Import idempotency using a stable batch checksum and source-row/variation identity.
6. Inactive-by-default enforcement at the database layer, not just in React.
7. Tax null/unknown handling without fallback to `tax_rate=0` or `tax_inclusive=true`.
8. Regression coverage for Sales, Store catalogue, and single Store Manager routing.

## 6. Release gates — all must pass

- [ ] Owner confirms accountant-approved GST rates and tax-inclusive/exclusive treatment.
- [ ] Owner defines cashier open-price permission and override rules.
- [ ] Owner confirms whether inventory mapping is needed and supplies exact mappings.
- [ ] Cost approval obtained if a disposable Supabase branch/environment is required.
- [ ] Isolated migration applies cleanly and rollback is verified.
- [ ] RLS tests pass for anonymous, Manager, Department, Store Manager and Owner roles.
- [ ] CSV/UI tests pass against the exact reviewed source fixture.
- [ ] Existing Sales, Store catalogue and department-indent regression tests pass.
- [ ] Preview/deployment checks complete.
- [ ] Owner separately approves any production migration/import/activation.
- [ ] PR separately approved for merge.

## 7. Current execution result

Completed:
- Rechecked PR #15 is open, draft, unmerged and mergeable.
- Rechecked the production Supabase project is healthy.
- Rechecked there are no Supabase development branches.
- Reviewed the Stage 15 integration design and preview component.
- Prepared this test matrix on the existing Stage 15 branch.

Not completed:
- No isolated database exists yet.
- No SQL migration has been applied or validated by PostgreSQL.
- No browser E2E or automated test suite has been run.
- No Vercel success is claimed.
- No production data/schema change, import, activation, PR merge or deployment occurred.

**Next gate:** approve a cost-bearing isolated Supabase test environment if one is needed, and provide the accountant/Owner tax and open-price decisions before implementation of the import/write path.
