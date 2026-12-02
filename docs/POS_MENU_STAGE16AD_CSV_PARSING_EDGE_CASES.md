# Stage 16AD — CSV parsing edge-case hardening

## Implemented
- Added a CSV text preflight scanner before SheetJS parsing.
- Handles UTF-8 BOM, CRLF/LF/CR line endings, escaped double quotes, quoted commas, and embedded newlines in quoted fields.
- Rejects unmatched quotation marks, quotes embedded in unquoted fields, and non-whitespace text after a closing quote.
- Rejects inconsistent column counts, more than 100 columns, cells over 32 KiB, and files over 20,000 parsed rows.
- Keeps the existing 10 MiB file-size guard and matrix header/data checks.
- The preview now reads local file text and validates it before passing the text to SheetJS. No upload or database write is introduced.
- Added a dedicated GitHub Actions workflow to run `npm run test:pos-csv-safety` and `npm run build` on this feature branch and PRs targeting main.

## Verification
- Executed the exact committed helper and test contents in a local Node.js v22 test runtime: 10 tests passed, 0 failed.
- The existing PR branch verification workflow completed successfully on commit `b0b177d7d5b1ffd6bf122d2e8a8c4fb3c96c0c78`, but its steps did not include the new POS CSV safety test suite.
- A dedicated workflow was added in commit `dcfbe85964b6426c07c3d9f398b4c36a687aef75`; its run was not yet returned at the time this note was written.
- No real browser upload/download automation was executed.
- The exact 420-row POS fixture remains unavailable, so no real menu file has been validated.

## Limits and safety
- This is a strict comma-delimited CSV structural preflight, followed by SheetJS parsing. If a supplier file uses a different delimiter, it must be reviewed rather than assumed valid.
- The 100-column, 32 KiB cell, 20,000-row, and 10 MiB limits are preview safeguards, not universal CSV format limits.
- Formula-like values are still review flags only; this stage does not sanitize or export them.
- Owner visibility remains client-side only and is not a security boundary.
- Production data, Supabase schema/RLS, POS menu import/activation, payments, inventory, and production deployment remain untouched.

## Gate
Stage 16AD local unit tests pass. Dedicated GitHub Actions confirmation, browser E2E, real 420-row fixture review, export sanitization, dependency remediation, and owner approval remain open. Keep PR #15 draft and do not merge or activate menu rows.
