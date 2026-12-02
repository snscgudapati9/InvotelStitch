# Stage 16Z — Commit Verified SheetJS Lockfile

Date: 2026-12-02

## Change

Committed the CI-generated SheetJS lockfile resolution into the feature branch.

- SheetJS version: `0.20.3`
- Resolved tarball: `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`
- Integrity: `sha512-oLDq3jw7AcLqKWH2AhCpVTZl8mf6X2YReP+Neh0SJUzV/BdZYjth94tG5toiMB1PPrYtxOCfaoUCkvtuH+3AJA==`
- License metadata: `Apache-2.0`
- Lockfile format: version 3

The package resolution and integrity values were copied from the successful GitHub Actions lockfile artifact for run `46916346782`. The committed lockfile root dependency now matches the official tarball URL in `package.json`.

Commit: `7abef74543485ff1719b488593e8c832cb096682`.

## Verification still required

The previous successful CI run tested the generated runner lockfile, not this newly committed lockfile blob. A fresh workflow run must verify clean `npm ci` against the committed lockfile. The branch Actions run for the new head has not yet appeared at the time of this note.

Browser upload/download testing remains outstanding and has not been claimed. The last successful synthetic suite covered the SheetJS API surface, ArrayBuffer parsing and report export round-trip.

## Security

The fresh audit after SheetJS update still reported 5 vulnerabilities (1 critical, 2 high, 2 moderate) in jsPDF, jsPDF-AutoTable, Vite, DOMPurify and esbuild. The SheetJS advisory findings were absent from that report. Do not treat the application as vulnerability-free.

## Scope and safeguards

Feature branch only. No production database/schema/RLS/function/Auth changes, POS import or activation, inventory changes, live transactions, production deployment or PR merge. PR #15 remains draft and unmerged.
