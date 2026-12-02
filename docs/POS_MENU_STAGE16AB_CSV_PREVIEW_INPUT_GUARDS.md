# Stage 16AB — POS CSV preview input guards

## Scope
This change adds client-side defensive validation to the Owner-only, read-only POS staging CSV preview. It does not add an import, approval, activation, database write, or production deployment path.

## Implemented
- Accept only filenames ending in .csv (case-insensitive).
- Reject missing, zero-byte, and files larger than 10 MiB before reading into memory.
- Reject a missing worksheet, missing/blank headers, duplicate headers (case/whitespace normalized), and files with no non-empty data rows.
- Added unit coverage for accepted and rejected file metadata and CSV matrix shapes.
- Added npm script `test:pos-csv-safety`.

## Verification performed
- Executed `node --test scripts/test-pos-csv-safety.mjs` against the committed helper/test contents in an isolated local Node runtime: 3 tests passed, 0 failed.
- GitHub Actions run was not returned for the latest branch commit during this execution; therefore this is not a CI pass.
- No browser automation or real browser upload/download test was executed.
- The exact 420-row POS staging fixture is still unavailable, so no real fixture validation is claimed.

## Security limitations / remaining work
- The Owner check in this React component is explicitly client-side visibility only, not an authorization boundary. Any future write endpoint must enforce Owner authorization server-side.
- The 10 MiB cap is a browser-side guard, not a server upload limit; this preview currently reads locally and does not upload.
- This stage does not validate business-level duplicate products, GST/tax correctness, price policy, or formula safety for exports.
- CSV parsing and rendering still require browser-level testing with malformed quoting, delimiter edge cases, very wide rows, and a real fixture.
- Keep production data, Supabase schema/RLS, POS activation, and deployment untouched.

## Gate
Stage 16AB input-guard unit checks pass locally. Do not mark browser security verification complete, do not import/activate menu rows, and do not merge PR #15 until CI, browser tests, exact fixture review, dependency remediation, and owner approval are complete.
