# Stage 16AD — CSV parsing edge-case hardening

## Implemented
- Added a CSV text preflight scanner before SheetJS parsing.
- Handles UTF-8 BOM, CRLF/LF/CR line endings, escaped double quotes, quoted commas, and embedded newlines in quoted fields.
- Rejects unmatched quotation marks, quotes embedded in unquoted fields, and non-whitespace text after a closing quote.
- Rejects inconsistent column counts, more than 100 columns, cells over 32 KiB, and files over 20,000 parsed rows.
- Keeps the existing 10 MiB file-size guard and matrix header/data checks.
- The preview reads local file text and validates it before passing the text to SheetJS. No upload or database write is introduced.
- Added a dedicated GitHub Actions workflow to run `npm run test:pos-csv-safety` and `npm run build`.

## Verification
- First dedicated Actions run `46920863688` failed in the new test suite: 7 passed, 3 failed. The CI log exposed incorrectly escaped test fixture strings (literal backslash sequences instead of real CSV line endings/BOM), not a production parser regression.
- Corrected the fixtures in commit `c4827d65647159f4da5936bea646c9345245bd08`.
- Re-ran the corrected test logic locally in Node.js v22: 10 passed, 0 failed.
- A successful dedicated Actions run for the corrected commit has not yet been confirmed. The prior failing workflow did not reach the build step.
- No real browser upload/download automation was executed.
- The exact 420-row POS fixture remains unavailable, so no real menu file has been validated.

## Limits and safety
- This is a strict comma-delimited CSV structural preflight, followed by SheetJS parsing. A supplier file using a different delimiter must be reviewed rather than assumed valid.
- The 100-column, 32 KiB cell, 20,000-row, and 10 MiB limits are preview safeguards, not universal CSV format limits.
- Formula-like values remain review flags only; this stage does not sanitize or export them.
- Owner visibility remains client-side only and is not a security boundary.
- Production data, Supabase schema/RLS, POS menu import/activation, payments, inventory, and production deployment remain untouched.

## Gate
Stage 16AD local unit tests pass. Corrected-commit Actions confirmation, browser E2E, real 420-row fixture review, export sanitization, dependency remediation, and owner approval remain open. Keep PR #15 draft and do not merge or activate menu rows.
