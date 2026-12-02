# Stage 16Q — Dependency Security Audit Review

Date: 2026-12-02  
Branch: `pos-menu-integration-design-stage15`  
Audited commit: `448a10b8e7656773e0f1b3008d52701e9a8c9a51`  
Evidence: GitHub Actions run `46889332327`, artifact `invotelstitch-stage16q-npm-audit` (artifact ID `15606024049`).

## Execution result

The Stage 16Q GitHub Actions verification job completed successfully. The workflow regenerated the lockfile in its runner workspace, installed from it with `npm ci`, ran the Auth role-resolution unit tests, built the production bundle, generated the npm audit JSON report, and uploaded both evidence artifacts.

This is a CI result for the PR branch. It is not a production deployment, browser E2E test, Auth/RLS integration test, or production-readiness approval.

## Audit summary

The preserved npm audit JSON reports **6 vulnerabilities**:

| Severity | Count |
|---|---:|
| Critical | 1 |
| High | 3 |
| Moderate | 2 |
| Low / Info | 0 |

The audited lockfile resolved these affected packages:

| Package | Resolved version | Direct/transitive | Audit severity | Notes |
|---|---:|---|---|---|
| `jspdf` | 2.5.2 | Direct | Critical | Multiple advisories; audit recommends 4.2.1, a major-version change |
| `jspdf-autotable` | 3.8.4 | Direct | High | Vulnerable range includes this version; audit recommends 5.0.9, a major-version change; it also depends on affected jsPDF |
| `dompurify` | 2.5.9 | Transitive | Moderate | Pulled in through jsPDF; audit recommends resolving through jsPDF update |
| `vite` | 5.4.21 | Direct dev dependency | High | Audit recommends 8.4.1, a major-version change |
| `esbuild` | 0.21.5 | Transitive dev dependency | Moderate | Pulled in through Vite; affected advisory concerns the development server |
| `xlsx` | 0.18.5 | Direct | High | Two advisories; npm audit reports no available fix |

The audit's `fixAvailable` field identifies major-version changes for jsPDF, jsPDF-AutoTable and Vite. It reports no available fix for the installed SheetJS `xlsx` package. Do not interpret the lack of an npm fix as proof that the package is safe.

## Application usage checked

The PR-branch source was inspected:

- `src/App.jsx` imports `xlsx`, `jspdf`, and `jspdf-autotable`.
- Its export utilities use SheetJS to create XLSX workbooks and jsPDF/AutoTable to generate PDF exports.
- `src/POSMenuStagingPreview.jsx` imports SheetJS and uses `XLSX.read` and `sheet_to_json` for workbook parsing.
- `vite.config.js` imports Vite and `@vitejs/plugin-react`.

Therefore, changing these packages has real application/build compatibility implications. The XLSX parsing/export and PDF export flows must be regression-tested, not merely compiled.

## Recommended remediation sequence (not yet applied)

1. **PDF stack:** assess a coordinated jsPDF 4.x + jsPDF-AutoTable 5.x upgrade in a separate feature-branch change. Review API compatibility and test every PDF export, table layout, Unicode/text handling, and any user-controlled text/metadata path. Confirm the resolved DOMPurify version is outside all reported vulnerable ranges.
2. **Build stack:** assess a coordinated Vite 8.x and compatible `@vitejs/plugin-react` upgrade. Vite 8 is a major migration from the current Vite 5 line; verify supported Node version, plugin peer dependencies, config behavior, dev server and production build. Do not upgrade Vite alone without checking the plugin compatibility matrix.
3. **Spreadsheet library:** investigate a maintained, compatible SheetJS distribution/version or a supported alternative. No automatic npm fix is available for the current `xlsx` package. Preserve import/export behavior and test malformed/untrusted workbook inputs in an isolated test harness. Do not silently substitute a different library.
4. After each isolated change, regenerate and commit the lockfile intentionally, run `npm ci`, Auth unit tests, production build, spreadsheet/PDF regression tests, and a fresh `npm audit --json`. Review the exact new dependency tree and audit report.
5. Keep the PR draft and unmerged until Owner review and all required gates pass.

## Scope and safety

- This commit records audit evidence and a remediation plan only.
- No dependency version, application runtime, lockfile, Supabase schema/policy/function, Auth user/role, inventory, POS menu, or production data was changed as part of this review.
- No `npm audit fix --force` or blind major upgrade was run.
- No production deployment or PR merge was performed.
- Existing Sales module, inventory records, and central Store Manager routing remain outside this dependency review and must remain unchanged.

## Current check

At the time of this review, the audited commit's Vercel status was `success`. The GitHub Actions verification job for run `46889332327` was `success`. These checks do not replace the dependency-specific regression tests listed above.
