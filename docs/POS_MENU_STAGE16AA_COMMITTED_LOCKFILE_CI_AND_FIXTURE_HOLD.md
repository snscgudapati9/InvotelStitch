# Stage 16AA — Committed Lockfile CI Verification and POS Fixture Hold

Date: 2026-12-02
Branch: `pos-menu-integration-design-stage15`
Commit under verification: `7abef74543485ff1719b488593e8c832cb096682`
GitHub Actions run: `46916883079`
Run URL: https://github.com/snscgudapati9/InvotelStitch/actions/runs/46916883079

## CI result

The verification run for the committed SheetJS lockfile completed successfully:
- Runner lockfile generation: passed.
- Clean `npm ci`: passed.
- Auth role-resolution tests: 8/8 passed.
- Spreadsheet compatibility tests: 3/3 passed.
- Vite production build: passed.
- Lockfile artifact upload: passed.
- npm audit report generation and artifact upload: passed.

This confirms the committed dependency change can be installed and the current unit/compatibility suites and production build pass in CI. It is not browser upload/download E2E coverage, live Supabase Auth/RLS integration testing, POS fixture validation, or production-readiness approval.

## Lockfile and SheetJS

Commit `7abef74543485ff1719b488593e8c832cb096682` updates the committed lockfile to:
- SheetJS version: `0.20.3`
- Official tarball: `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`
- Integrity: `sha512-oLDq3jw7AcLqKWH2AhCpVTZl8mf6X2YReP+Neh0SJUzV/BdZYjth94tG5toiMB1PPrYtxOCfaoUCkvtuH+3AJA==`

The lockfile was re-fetched from the feature branch after the commit. The CI run for this exact commit succeeded.

## Current dependency audit

The run's preserved npm audit JSON was inspected. It reports 5 vulnerabilities:
- Critical: 1 (`jspdf`)
- High: 2 (`jspdf-autotable`, `vite`)
- Moderate: 2 (transitive `dompurify`, `esbuild`)

The report's suggested fixes are major-version changes:
- `jspdf` 4.2.1
- `jspdf-autotable` 5.0.9
- `vite` 8.4.1 (also resolves the reported `esbuild` path)
- DOMPurify is transitive through jsPDF.

No force upgrade was run. Keep the PDF dependency pair and Vite/plugin stack as separate compatibility workstreams. Until remediated, do not expose the Vite development server to untrusted networks; treat untrusted input as untrusted in spreadsheet and PDF export paths. A successful build does not clear these audit findings.

## POS fixture gate

The validator requires the exact prepared 420-row staging CSV and asserts all previously documented invariants. No matching prepared source CSV has been provided in the current working context. The unrelated inventory/item CSV must not be substituted and a fixture must not be fabricated.

Therefore:
- POS menu validator not run.
- No import, activation, or menu data write performed.
- No GST/tax treatment inferred.
- Await the exact prepared 420-row staging CSV before the next fixture execution.

## Release and production safeguards

- PR #15 remains draft and unmerged.
- No production Supabase schema, RLS, policies, functions, Auth users/roles, POS data, inventory, sales, vendor payments, or transactions were changed.
- No deployment or production migration was performed.
- No force push or branch rewrite was performed.

## Next execution gates

1. Obtain the exact prepared 420-row POS staging CSV and run the existing validator without changing its invariants.
2. Perform isolated browser upload/download tests using synthetic workbooks.
3. Assess the PDF package pair upgrade and Vite/plugin major upgrade independently, with regression tests and fresh audit evidence.
4. Run isolated Supabase Auth/RLS integration tests only against an explicitly designated non-production project.
5. Keep PR #15 draft until Owner review and all release gates are satisfied.
