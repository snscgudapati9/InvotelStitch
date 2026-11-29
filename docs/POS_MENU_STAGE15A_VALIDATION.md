# Stage 15A — POS Menu Staging Preview Validation

Date: 2026-11-29

## Source inspected
Library source: `POS_Menu_Import_Staging.csv`

The exact prepared CSV was reopened and parsed for this validation. It contains 420 data rows and 30 columns.

## Verified dataset totals

| Check | Observed |
|---|---:|
| Sellable staging rows | 420 |
| Distinct source row numbers | 304 |
| Rows with a variation name | 222 |
| Rows without a variation name | 198 |
| `READY_FOR_OWNER_REVIEW` | 251 |
| `REVIEW_GST` | 165 |
| `OPEN_PRICE_ENTRY_REQUIRED` | 3 |
| `BLOCKED_UNPRICED` | 1 |
| Missing prepared GST rate | 166 |
| Tax-inclusive treatment not supplied | 420 |
| Active rows | 0 |
| `PREPARE_ONLY` import action | 420 |
| Rows allowing manual price entry | 3 |

## Preview field mapping

The current preview component reads the actual staging headers:
- `menu_display_name` → menu item
- `category` → category
- `selling_price` → displayed price
- `gst_rate` → GST value / missing-GST filter
- `tax_inclusive_status` → tax treatment status
- `price_status` → review status and exception filters
- `is_active` → active flag
- `source_row_number` → source row reference
- `variation_name` → variation label

All mapped columns are present in the inspected CSV. No blank `menu_display_name` values were found.

## Validation interpretation

- The 166 rows with blank `gst_rate` are counted as GST missing; this is not the same as the 165 rows whose `price_status` is `REVIEW_GST`.
- All 420 rows have `tax_inclusive_status = NOT_SUPPLIED_REQUIRES_OWNER_CONFIRMATION`.
- All 420 rows are inactive and marked `PREPARE_ONLY`.
- The 3 open-price rows and 1 blocked-unpriced row remain exceptions; this preview does not resolve or activate them.

## Scope and limitations

- This is source-file and field-mapping validation, not a browser end-to-end test.
- No production Supabase reads or writes were required for this file check.
- No production schema/data changes, imports, approvals, activations, or migrations were performed.
- The preview's Owner visibility check uses client-side app role state only. It is not a security boundary; future write operations must enforce Owner authorization server-side.
- Vercel deployment/build status must be checked separately; this report does not claim a successful deployment.
