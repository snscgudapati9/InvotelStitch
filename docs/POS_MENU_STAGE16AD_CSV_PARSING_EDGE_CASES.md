# Stage 16AD — CSV parsing edge-case hardening

## Implemented
- Added a CSV text preflight scanner before SheetJS parsing.
- Handles UTF-8 BOM, CRLF/LF/CR line endings, escaped double quotes, quoted commas, and embedded newlines in quoted fields.
- Rejects unmatched quotation marks, quotes embedded in unquoted fields, and non-whitespace text after a closing quote.
- Rejects inconsistent column counts, more than 100 columns, cells over 32 KiB, and files over 20,000 parsed rows.
- Keeps the existing 10 MiB file-size guard and matrix header/data checks.
- Preview reads local file text and validates it before SheetJS parsing. No upload or database write is introduced.

## CI evidence and correction
- Dedicated workflow: `.github/workflows/pos-csv-safety.yml`, running `npm ci`, `npm run test:pos-csv-safety`, and `npm run build`.
- First dedicated Actions run `46920863688` failed: 7 passed, 3 failed. The log exposed escaped test fixture strings which represented literal slash sequences rather than actual BOM/line endings. The build step was skipped.
- Corrected fixtures committed as `c4827d65647159f4da5936bea646c9345245bd08`.
- Re-executed exact committed helper/test contents locally using Node.js: 10 passed, 0 failed.
- A successful GitHub Actions run for the corrected fixture commit has not yet been confirmed. This documentation update is intended to trigger a fresh branch push workflow; its result must be checked separately.
- No real browser upload/download automation was executed.
- Exact 420-row POS fixture remains unavailable.

## Limits and safety
- Strict comma-delimited structural preflight followed by SheetJS parsing; other delimiters require review.
- Limits (10 MiB, 20,000 rows, 100 columns, 32 KiB/cell) are preview safeguards, not universal CSV limits.
- Formula-like values are review flags only; no export/sanitization workflow is implemented.
- Owner visibility is client-side only, not an authorization boundary.
- Production data, Supabase schema/RLS, POS import/activation, payments, inventory, and production deployment remain untouched.

## Gate
Local tests pass. Fresh dedicated CI confirmation, browser E2E, real fixture review, export sanitization, dependency remediation, and owner approval remain open. Keep PR #15 draft and do not merge or activate menu rows.
