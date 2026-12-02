# Stage 16Y — SheetJS CI and Security Audit Results

Date: 2026-12-02  
Workflow run: `46916346782`  
Run URL: https://github.com/snscgudapati9/InvotelStitch/actions/runs/46916346782  
Tested code head: `8f87c1b1ebb3cfa2b990f2bf1d6b16ca11937f6a`

## CI result

**GitHub Actions run completed successfully.**
- Runner lockfile regeneration: passed.
- Clean `npm ci`: passed.
- Auth role-resolution tests: 8/8 passed.
- SheetJS compatibility tests: 3/3 passed.
- Vite production build: passed.
- Lockfile artifact upload: passed.
- npm audit JSON generation and artifact upload: passed.

Vercel status for the tested code head was success.

## Exact lockfile artifact inspection

Artifact: `invotelstitch-stage16i-package-lock`  
Artifact ID: `15625420504`

Inspected the generated lockfile from the CI artifact:
- `node_modules/xlsx` version: `0.20.3`
- Resolved URL: `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`
- Integrity: `sha512-oLDq3jw7AcLqKWH2AhCpVTZl8mf6X2YReP+Neh0SJUzV/BdZYjth94tG5toiMB1PPrYtxOCfaoUCkvtuH+3AJA==`
- Lockfile package license metadata: `Apache-2.0`

This proves the CI-generated lockfile used the exact official tarball and recorded integrity metadata. **The artifact is runner-generated only; the repository's committed package-lock.json has not yet been replaced with this generated lockfile.** The workflow currently regenerates the lockfile in its runner workspace before `npm ci`. A reviewed, committed lockfile update remains a required reproducibility task before merging.

## Fresh npm audit

Artifact: `invotelstitch-stage16q-npm-audit`  
Artifact ID: `15623453680`

Fresh audit summary after the SheetJS upgrade:
- Total: **5** vulnerabilities
- Critical: **1**
- High: **2**
- Moderate: **2**
- Low: 0

The previous `xlsx` advisory findings are no longer present in this report. Remaining findings are:
- `jspdf` 2.5.2 — critical; audit recommends 4.2.1 (major).
- `jspdf-autotable` 3.8.4 — high; audit recommends 5.0.9 (major).
- `vite` 5.4.21 — high; audit recommends 8.4.1 (major).
- `dompurify` 2.5.9 — moderate, transitive through jsPDF; audit recommends jsPDF 4.2.1.
- `esbuild` 0.21.5 — moderate, transitive through Vite; audit recommends Vite 8.4.1.

No force upgrades were applied. These remaining major-version upgrades need their own isolated compatibility work. The SheetJS upgrade does not make the whole application dependency graph vulnerability-free.

## Decision

The official SheetJS 0.20.3 tarball passes the current synthetic compatibility tests and CI build. Retain it as the candidate spreadsheet dependency, subject to:
1. committing the generated, reviewed package-lock.json to the feature branch;
2. browser upload/download testing with synthetic workbooks;
3. review of remaining PDF/Vite dependency vulnerabilities.

## Safety and PR status

No production Supabase schema, RLS, policies, functions, Auth users, roles, POS imports, inventory, Sales or Store workflows changed. No production deployment or PR merge occurred. PR #15 remains draft/unmerged.
