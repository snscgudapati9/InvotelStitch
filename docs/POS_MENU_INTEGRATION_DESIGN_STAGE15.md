# POS Menu Integration Design — Stage 15

## Status and safety boundary

This is a design-only stage. It does not import menu data, alter production tables, change existing Sales behaviour, or activate menu rows.

- Production Supabase project remains read-only.
- Existing `public.items` inventory master is preserved.
- Existing internal Store catalogue and department-indent workflow remain unchanged.
- Existing legacy Sales module remains unchanged.
- All POS menu rows remain inactive until explicit Owner approval and tax configuration confirmation.
- Any production migration requires separate explicit approval.

## Current verified inputs

### Source menu file

The supplied POS menu CSV contains 304 source rows across 40 categories. Variation expansion produces 420 sellable rows, including 222 variation rows and 198 base/no-variation rows.

Source GST is supplied for 203 source rows; 101 source rows have blank GST. After variation expansion, 166 prepared sellable rows require GST review. All 420 prepared rows have tax-inclusive/exclusive treatment marked as not supplied and requiring Owner confirmation.

Price review:
- 251 rows: ready for Owner review (not activation).
- 165 rows: GST review required.
- 3 rows: open-price entry workflow required.
- 1 row: blocked zero-priced variation.

Open-price items: Open Food, Open Liquer, Open Beverage.
Zero-priced variation: Budweiser 500ml – BUCKET.

All prepared rows are inactive. Existing inventory contains 337 items. Current live `public.pos_menu_items` count is 0.

### Current POS table constraints

`public.pos_menu_items` currently contains:
- `id`, `item_id`, `display_name`, `category`, `selling_price`, `tax_rate`, `tax_inclusive`, `is_active`, timestamps.
- `item_id` is nullable and references `public.items(id)` with ON DELETE RESTRICT.
- UNIQUE(`item_id`) means one inventory item cannot be linked to multiple menu variation rows.
- `tax_rate` and `tax_inclusive` are NOT NULL with defaults 0 and true.

The defaults must not be used to silently convert unknown tax values into zero GST or tax-inclusive pricing.

## Architecture boundary

Keep four responsibilities separate:

1. **Internal Store catalogue** — reads `public.items`; supports department indent creation.
2. **POS Menu management** — maintains sellable menu rows, categories, variants, prices, source traceability and approval state.
3. **Cashier POS / Orders** — consumes only approved and active POS menu rows; records orders and payment events.
4. **Inventory and purchasing** — remains based on `public.items`, purchase orders, goods receipts, stock batches and stock movements.

Do not route POS menu imports through `ECommerceModule.jsx`. That module is the internal supply catalogue and indent workflow. Do not replace the legacy Sales module as part of menu ingestion.

## Proposed import lifecycle

1. Upload source CSV to a non-production staging workflow.
2. Preserve each source row and its source row number, source item name, category, source codes, source GST/tax fields and raw price.
3. Expand variations into sellable rows while retaining parent/source-row identifiers and variation labels.
4. Validate required display name, category, positive price (except explicitly configured open-price items), GST and tax-treatment confirmation.
5. Mark exceptions and prevent activation when any required field is unresolved.
6. Owner reviews and approves menu rows.
7. Only approved rows may be activated and exposed to the cashier POS.
8. Record import batch, source row, approval actor and timestamps for auditability.

## Data model requirements for a future migration

A dedicated import batch and staging layer is recommended rather than loading unreviewed rows directly into `public.pos_menu_items`.

Suggested staging entities (names illustrative; not deployed):
- `pos_menu_import_batches`: source filename, checksum, row counts, status, uploaded_by, created_at, reviewed_by, reviewed_at.
- `pos_menu_import_rows`: batch_id, source_row_number, source_item_name, parent_category, category, source item/code fields, variation_label, raw_price, source_gst_rate, source_tax_type, normalized selling_price, reviewed GST/tax treatment, validation_status, exception_codes, approved_by, approved_at.
- Optional `pos_menu_items` extensions or a related mapping table for source-row lineage and variation identity.

Do not assume `item_id` is required for a sellable menu row. Keep it nullable until a deliberate, audited inventory mapping is confirmed. Do not relax the current UNIQUE(item_id) constraint without evaluating whether a separate mapping table is safer.

## Tax and price rules

- Preserve source GST exactly; blank GST stays unresolved, not zero.
- Never infer inclusive/exclusive treatment from the source because it is not supplied.
- Do not use database defaults to fill missing tax decisions.
- Keep zero-priced rows blocked unless an explicit cashier open-price policy is designed and approved.
- Open Food, Open Liquer and Open Beverage require a controlled cashier-entered-price workflow, including permission, required price validation and order audit trail.
- The Budweiser 500ml – BUCKET zero-price variation remains blocked until the owner supplies a valid price.
- Confirm GST and billing configuration with the accountant/Owner before activation.

## Import acceptance checks

Before any import:
- Source rows = 304.
- Sellable rows = 420.
- Variation rows = 222.
- Base/no-variation rows = 198.
- All rows inactive by default.
- Source-row lineage present on every expanded row.
- No automatic inventory item mapping.
- Missing GST and missing tax-treatment records remain blocked from activation.
- Open-price items remain inactive until cashier workflow approval.
- Zero-priced variation remains blocked.
- Re-import of the same source batch must not create duplicates; use a stable batch checksum and source-row/variation identity.
- Import preview must show inserted, updated, skipped and blocked counts before commit.

## Implementation sequence after design review

- Stage 15A: Build Owner-only POS menu staging preview UI; no production writes.
- Stage 15B: Add staging schema migration in a disposable/test Supabase environment and validate constraints/RLS.
- Stage 15C: Add explicit import confirmation and idempotency controls.
- Stage 15D: Add Owner review/approval and inactive-by-default activation.
- Stage 15E: Connect cashier POS read-only to approved active menu rows; keep order/payment write path separate and tested.
- Stage 15F: Accountant/Owner confirms GST configuration; only then approve activation.

## Explicit non-goals

- No changes to the internal Store catalogue.
- No changes to the single Store Manager routing rule.
- No replacement of existing Sales, payment, reporting or inventory modules.
- No automatic linking of the 420 sellable rows to the 337 inventory records.
- No production migration, import, activation, merge or deployment in this stage.

## Decision gates

The following require explicit Owner confirmation before implementation can progress:
1. Accountant-confirmed GST rates and inclusive/exclusive billing treatment.
2. Whether open-price items are allowed at cashier and which roles may enter/override prices.
3. Whether any menu item should be mapped to inventory, and the exact one-to-one mapping.
4. Approval to validate the proposed migration in a separate disposable/test Supabase environment if that environment has cost implications.
