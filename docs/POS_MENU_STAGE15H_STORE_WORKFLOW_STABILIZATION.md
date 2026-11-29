# Stage 15H — Internal Store Workflow Stabilization Audit

**Status:** Static source review and release checklist only. No application code, production data, schema, or permissions changed.  
**Scope:** Existing internal Store / Restaurant Supply Store experience. Ecommerce feature expansion is deferred until the core Store workflow is proven.

## 1. Design direction

Retain the existing warm, premium restaurant identity: paper/cream surfaces, charcoal header, paprika accent, sage operational-success accent, compact product cards, clear search and filters. This is a modern operational UI with restrained vintage restaurant character—not a full vintage storefront.

Do not redesign the visual system in this stabilization stage. Keep the current visual language consistent across catalogue, indent review, issue and collection screens. Prioritize clarity and responsive behavior over decorative elements.

## 2. Current Store flow observed in source

1. Approved staff sign in through Supabase Auth.
2. Owner / Store Manager can browse the active shared `public.items` catalogue.
3. Department users can browse the secured department catalogue and prepare a request basket.
4. Department user submits through `submit_department_indent`.
5. One central Store Manager reviews submitted indents through `review_department_indent`.
6. Store Manager issues actual quantities through `store_mark_indent_ready`; the workflow reports FIFO stock deduction at issue and generates a one-time collection PIN.
7. Department receiver confirms collection through `department_collect_indent`; collection confirmation should not deduct stock a second time.

The central routing rule remains: every department's indent goes to the same Store Manager queue.

## 3. Static code observations — verify before changing

### E-Commerce / catalogue
- Catalogue reads active rows from `public.items`; department users use `get_department_catalogue`.
- Search, department/category filters, quantity basket and refresh are present.
- Current basket is explicitly a preview for Owner/Store Manager; only department-user accounts submit an indent.
- Owner/Store Manager purchase costs are not shown in the catalogue cards.
- Role resolution currently uses an email-keyed `app_user_roles` lookup and `maybeSingle()`. Multi-role/multi-department behavior is not established; do not add multiple assignments until that decision and query behavior are tested.
- The Owner email is hardcoded in the client. Treat this as a current implementation constraint, not a secure authorization boundary.

### Store Manager indent review
- Queue loads only `SUBMITTED` indents.
- Store Manager can edit approved quantities within the requested quantity, then accept or reject through `review_department_indent`.
- UI explicitly says approval does not issue stock.
- Verify server-side authorization, duplicate submission protection, stale queue handling, and that every department reaches this same queue.

### Stock issue and department collection
- Store/Owner issue workflow calls `store_mark_indent_ready`.
- UI states stock is deducted from FIFO at issue and one `DEPARTMENT_ISSUE` movement is written.
- Department user confirms collection with a six-digit PIN and receiver name through `department_collect_indent`.
- UI states collection confirmation does not deduct stock again.
- Before release, test issue quantities cannot exceed approved quantities, repeated issue calls cannot double-deduct, PIN expiry/attempt limits work, and a PIN cannot be reused after successful collection. These must be verified server-side, not assumed from the UI.

### Staff access
- Owner UI assigns Department User email and department through `owner_set_department_user`.
- The current screen does not provision Auth accounts or send invitations.
- Confirm that assignment/revocation RPCs enforce verified Owner authorization and that department scope is checked by database policies/RPCs.

## 4. Production data constraint

The last read-only production audit found:
- 337 item master rows.
- 4 active departments.
- 0 indents and 0 indent lines.
- 0 stock batches and 0 stock movements.

Therefore the production database currently has no real indent or stock history with which to prove the full end-to-end Store flow. Do not create fake production transactions to make the screen look populated. Use an isolated, approved test environment with synthetic fixtures for workflow validation.

## 5. Must-pass Store acceptance tests

| ID | Scenario | Expected result |
|---|---|---|
| STORE-01 | Owner / approved Store Manager opens catalogue | Active inventory catalogue loads; purchase costs remain hidden |
| STORE-02 | Department user opens catalogue | Only approved department catalogue scope is available |
| STORE-03 | Department A submits an indent | One indent is created and appears in the single Store Manager queue |
| STORE-04 | Department B submits an indent | Same central Store Manager queue receives it |
| STORE-05 | Store Manager approves partial quantities | Approved quantities are saved; stock is not yet deducted |
| STORE-06 | Store Manager rejects an indent | Rejection is recorded; no stock movement occurs |
| STORE-07 | Store Manager issues approved quantities | FIFO stock is deducted exactly once and movement is auditable |
| STORE-08 | Issue quantity exceeds approved quantity | Server rejects the request |
| STORE-09 | Same issue request is repeated | No duplicate stock deduction or duplicate movement |
| STORE-10 | Correct receiver PIN and name submitted | Collection is recorded once; no second stock deduction |
| STORE-11 | Wrong, expired, reused or locked PIN | Collection is denied; no stock changes |
| STORE-12 | Department user tries to view another department's indent | Server denies access |
| STORE-13 | Browser role/localStorage is tampered | No additional database/API permissions are gained |
| STORE-14 | Role is deactivated | Access is denied according to approved revocation SLA |
| STORE-15 | 337 item records are compared before/after tests | Existing inventory remains unchanged except explicitly approved test fixtures in isolated DB |

## 6. UI stabilization checks

- Mobile and desktop catalogue layouts do not overflow.
- Product name, category, department and unit remain readable.
- Basket quantities remain correct when filtering/searching.
- Empty catalogue, loading, network error and no-results states are clear.
- Refresh does not silently clear a draft basket.
- Review/issue/collection actions show pending, success and failure states.
- Destructive or stock-changing actions require clear confirmation.
- Keep the current cream/charcoal/paprika/sage design tokens; avoid adding unrelated themes.

## 7. Deferred ecommerce enhancements

Do not add these until STORE-01 through STORE-15 pass:
- Product images and richer product detail pages.
- Wishlist/favourites and recently ordered items.
- Smart reorder suggestions and saved shopping lists.
- Supplier-facing catalogue, online payments or public checkout.
- AI chatbot, analytics widgets, promotions or loyalty features.

This internal Store is a department procurement/request workflow, not a public consumer checkout. New features must preserve that distinction.

## 8. Release gates and safety record

- Run isolated role/RLS/RPC tests before any production cutover.
- Confirm existing Sales module, Item Master, purchasing, GRN/FIFO and Google Sheets sync regressions.
- Do not import POS menu rows into inventory or link them automatically.
- No production migration, role changes, stock transaction, or data import is authorized by this document.
- No production changes were made during this audit.
- No browser E2E, SQL/RPC integration, or real staff acceptance test is claimed as completed.
