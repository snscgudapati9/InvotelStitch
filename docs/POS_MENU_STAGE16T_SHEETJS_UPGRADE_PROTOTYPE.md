# Stage 16T — Official SheetJS Upgrade Prototype

Date: 2026-12-02  
Branch: `pos-menu-integration-design-stage15`  
Implementation head: `dbc9a60f38e1f85fe44b8f034976543fb2f465ea`

## Changes made

1. Changed the `xlsx` dependency in `package.json` from the stale npm registry range `^0.18.5` to the exact official SheetJS CDN tarball:
   `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`.
2. Kept the existing `import * as XLSX from "xlsx"` statements and existing application call sites unchanged.
3. Added `scripts/test-spreadsheet-compatibility.mjs` with synthetic in-memory workbooks:
   - checks the exact read/import and report-export APIs used by InvotelStitch;
   - creates an XLSX workbook, converts it to an ArrayBuffer, then exercises the current upload parsing options;
   - verifies report export round-trip, sheet name, row/column ordering and that a string beginning with `=` remains a string cell rather than a formula.
4. Added `npm run test:spreadsheet-compatibility`.
5. Added the spreadsheet compatibility test step to `.github/workflows/pr-branch-verification.yml`, after clean dependency installation and before the production build.

## Official source basis

SheetJS official documentation lists 0.20.3 as the current Community Edition release and explicitly documents installing the tarball from `cdn.sheetjs.com` with npm while continuing to import it as `xlsx`:
- https://docs.sheetjs.com/docs/getting-started/installation/nodejs/
- https://docs.sheetjs.com/docs/getting-started/installation/frameworks/
- https://cdn.sheetjs.com/

The existing InvotelStitch call sites use `read`, `sheet_to_json`, `json_to_sheet`, `book_new`, `book_append_sheet`, and `writeFile`. The synthetic tests check those APIs and exercise parsing/export round-trip behavior, but do not replace browser testing.

## Validation status

- GitHub branch commits created successfully.
- GitHub Actions workflow has been updated to regenerate the lockfile in the runner, run `npm ci`, run Auth tests, run the new spreadsheet tests, build, and upload audit evidence.
- At documentation time, the latest head's GitHub Actions run had not yet appeared. Vercel status was pending.
- No local package install or local test execution is claimed. The execution environment does not have a repository checkout, and no local dependency install was performed.
- The committed `package-lock.json` has not yet been regenerated. CI regenerates a runner-local candidate before `npm ci`; the resulting artifact must be inspected before accepting a committed lockfile update.
- The test fixture uses synthetic in-memory data only. No employee, POS, inventory, vendor, payment or production workbook was read or changed.

## Remaining gates

1. Confirm the workflow run for this exact head succeeds, including lockfile generation, clean install, spreadsheet tests, build and audit artifact.
2. Inspect the generated lockfile artifact to confirm exact tarball URL, version and integrity.
3. Inspect the fresh npm audit report. Do not suppress residual advisories or assume an external tarball is automatically represented accurately by registry audit metadata.
4. If CI fails or audit evidence is inconclusive, revert/hold the dependency change; do not merge.
5. Browser upload/download testing with synthetic files remains required before release.

## Safety

No production Supabase schema, RLS, policies, functions, Auth users, roles, or data changed. No POS menu import/activation, inventory mapping, deployment, or PR merge occurred. Existing Sales and Store workflows, including one central Store Manager serving all department indents, were not changed. PR #15 remains draft and unmerged.
