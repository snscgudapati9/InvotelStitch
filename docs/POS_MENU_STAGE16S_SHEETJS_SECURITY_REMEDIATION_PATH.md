# Stage 16S — SheetJS Security Remediation Path and Migration Gate

Date: 2026-12-02  
Branch: `pos-menu-integration-design-stage15`  
Baseline: `ae73f6dab0315539e491ff2a9c6b2e348c3fcc44`

## Decision

**Do not replace SheetJS with an unrelated parser yet.** The official SheetJS distribution provides a maintained release channel outside the stale npm registry package. The current official SheetJS CDN release listed at review time is **0.20.3**. Official installation guidance explicitly supports installing its tarball with npm while retaining the import name `xlsx`.

Official sources reviewed:
- SheetJS CDN release index: https://cdn.sheetjs.com/
- SheetJS Node.js installation: https://docs.sheetjs.com/docs/getting-started/installation/nodejs/
- SheetJS Frameworks and Bundlers: https://docs.sheetjs.com/docs/getting-started/installation/frameworks/
- GitHub advisory GHSA-4r6h-8v6p-xvw6: https://github.com/advisories/GHSA-4r6h-8v6p-xvw6
- GitLab advisory index for xlsx: https://advisories.gitlab.com/pkg/npm/xlsx/

The official installation page says the npm registry's `xlsx` package is stale at 0.18.5 and directs projects to the official CDN tarball. It documents installing the tarball using npm and importing it as `xlsx`. The official CDN currently lists 0.20.3. The advisory records identify fixes for the reported prototype-pollution and ReDoS issues in releases distributed through the official CDN (0.19.3 and 0.20.2 respectively).

This changes the Stage 16R decision: a third-party parser replacement is not the preferred first path. A controlled update to the official SheetJS 0.20.3 tarball is the lowest-API-change candidate.

## InvotelStitch source impact

Current PR source uses only a small subset of SheetJS:

### `src/App.jsx` — report export
- `XLSX.utils.json_to_sheet(cleaned)`
- `XLSX.utils.book_new()`
- `XLSX.utils.book_append_sheet(wb, ws, "Report")`
- `XLSX.writeFile(wb, filename + ".xlsx")`

### `src/POSMenuStagingPreview.jsx` — workbook upload parsing
- `XLSX.read(buffer, { type: "array", raw: false })`
- `XLSX.utils.sheet_to_json(sheet, { defval: "", raw: false })`

Official docs show the same module import name for the CDN package, but API compatibility must be proven by build and behavioral tests in this repository before adoption.

## Proposed implementation (not yet applied)

In an isolated feature-branch commit:
1. Replace the npm-registry semver dependency `xlsx: ^0.18.5` with the official fixed tarball URL, pinned to `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`.
2. Regenerate `package-lock.json` through npm and inspect that the lockfile resolves the tarball URL, package identity, version, integrity and dependency graph as expected.
3. Confirm clean `npm ci` can retrieve and install the pinned tarball in GitHub Actions. If CDN availability or artifact integrity cannot be established, stop; do not fall back silently to an unofficial republisher.
4. Keep all existing import statements and call sites unchanged for the first compatibility test.
5. Run a fresh npm audit and inspect whether the two xlsx advisories are cleared for the resolved tarball. If npm audit does not recognize the external package metadata, preserve that limitation explicitly and verify the exact resolved version and official tarball integrity; do not suppress findings without evidence.
6. Run spreadsheet regression tests with synthetic fixtures before accepting the upgrade.

## Required regression matrix

### Read/import
- Valid workbook with multiple sheets.
- First sheet selection behavior.
- Blank cells and `defval: ""` behavior.
- Numeric cells and `raw: false` behavior.
- Formula cells and cached values.
- Duplicate and blank column headers.
- Missing worksheet / empty workbook.
- Malformed and truncated workbook bytes.
- Oversized workbook rejection / memory behavior.
- Crafted workbook fixtures for known advisory classes, kept isolated and non-production.

### Export
- JSON-to-sheet output preserves row and column order.
- Workbook and `Report` sheet names remain correct.
- `writeFile` downloads a readable `.xlsx` file.
- Empty and large reports work.
- No formulas are introduced from untrusted text values (verify string cells remain strings).

### CI
- `npm ci`
- `npm run test:auth-role-resolution`
- `npm run build`
- New spreadsheet unit/fixture tests
- `npm audit --json` and review of every remaining finding

## Supply-chain controls

- Pin the exact official tarball version; do not use an unpinned `latest` URL.
- Preserve the lockfile's integrity metadata.
- Review the tarball origin and checksum through the package manager's recorded integrity.
- Do not add a third-party republisher as an unreviewed supply-chain dependency.
- Do not use `npm audit fix --force`.
- Do not commit vendor binaries unless the official package CDN's availability or deployment constraints justify a separately reviewed vendoring decision.

## Status and safety

This stage is a documented remediation decision only. No dependency, lockfile, application code, production data, Supabase schema/policies/functions, Auth users/roles, POS menu, or inventory was changed. No deployment or PR merge occurred. The existing Sales module and central Store Manager routing remain unchanged.

**Next stage:** implement the pinned official SheetJS tarball on the feature branch only, then run CI and the spreadsheet regression matrix. Keep PR #15 draft/unmerged until Owner review and all required gates pass.
