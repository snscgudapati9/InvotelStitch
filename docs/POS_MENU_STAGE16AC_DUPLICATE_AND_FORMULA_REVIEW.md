# Stage 16AC — Duplicate and formula-like cell review

## Scope
This change extends the local, read-only POS staging preview. It flags repeated menu identities and spreadsheet-formula-like cell prefixes for human review. It does not alter source values or write data.

## Implemented
- Duplicate identity key uses normalized menu name + category + variation; the first occurrence is retained and subsequent matching rows are flagged.
- Formula-like text is detected when a cell begins with optional whitespace/control characters followed by =, +, @, or -. The scan covers source CSV fields and excludes preview metadata.
- Preview summary now displays duplicate-row and formula-like-cell counts.
- Added filters and per-row safety flags.
- Source values remain unchanged. These are review warnings, not automatic corrections.

## Verification
- Ran `node --test scripts/test-pos-csv-safety.mjs` in an isolated local Node runtime using the committed helper and test logic: 6 tests passed, 0 failed.
- The tests cover file size/type, empty and duplicate headers, duplicate identity normalization, formula-like prefixes, and source-value preservation.
- No GitHub Actions run was returned for the latest branch commits during this execution.
- No browser E2E test, export workflow test, or real 420-row fixture validation was performed.

## Limitations and safety
- Formula-like detection is not the same as formula sanitization. Since this preview has no export action, no values are rewritten. If CSV/XLSX export is introduced, every untrusted text cell must be safely encoded for the target spreadsheet format and verified with export-specific tests.
- A leading minus sign may flag a legitimate negative numeric string; review the flagged cell rather than assuming it is malicious.
- Duplicate identity matching is a review heuristic, not proof that two products are identical. Different variations remain distinct; rows without a name are not grouped.
- This is client-side preview logic only. The Owner visibility check is not a security boundary.
- Production data, Supabase schema/RLS, POS import/activation, payments, inventory, and deployments remain untouched.

## Gate
Stage 16AC local unit checks pass. Browser security verification, exact fixture review, export-specific protection, CI confirmation, dependency remediation, and owner approval remain open. Keep PR #15 draft and do not merge or activate menu rows.
