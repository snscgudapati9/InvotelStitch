# Stage 16U — CI Failure Analysis and Test Correction

Date: 2026-12-02  
Branch: `pos-menu-integration-design-stage15`

## First CI execution

Workflow run: https://github.com/snscgudapati9/InvotelStitch/actions/runs/46910881976  
Run ID: `46910881976`  
Initial tested head: `25507306527a8d8c4a6fb8a5442ca7bfdad8ed72`

Completed steps:
- Runner-local lockfile regeneration: passed.
- Clean `npm ci` from generated lockfile: passed.
- Auth role-resolution tests: 8/8 passed.
- Spreadsheet compatibility suite: 1/3 passed, 2/3 failed.
- Build and artifact uploads were skipped after the test failure.

## Failures found and corrections committed

1. **ArrayBuffer fixture assumption:** SheetJS `XLSX.write(..., { type: "array" })` returned an ArrayBuffer in the CI runtime. The fixture incorrectly assumed a typed array and accessed `.buffer`. Updated the fixture to support either an ArrayBuffer or a typed-array result.
2. **Text conversion behavior:** the production upload parser explicitly uses `raw: false`; numeric cells therefore round-trip as formatted strings. Updated export assertions to expect the documented parser behavior while separately verifying the cell remains a string and has no formula field.
3. Kept boolean upload fixture assertions aligned with SheetJS boolean cell values.

Correction commits:
- `89e4faf8efb03a10c44d240fd0e8101bd6f060ab`
- `642cce5494a51abc65cb4acc2f0c856d5db4c113`

## Current verification

The correction is committed on the feature branch. A new CI run for the corrected head is required before calling the suite green. Do not use the earlier failed run as evidence of success.

## Dependency/security evidence

The failed run did complete `npm ci` using the runner-generated lockfile and reported 5 vulnerabilities (2 moderate, 2 high, 1 critical). It did not reach the audit artifact step, so no fresh structured audit report or lockfile artifact was uploaded. The older six-finding report relates to the previous dependency graph and must not be treated as the current result.

## Safety and release gate

No production Supabase changes, Auth users/roles, POS imports, inventory edits, or deployment/merge were performed. Vercel's previous status was success for the tested head, but it does not replace the corrected GitHub Actions run. PR #15 remains draft/unmerged.
