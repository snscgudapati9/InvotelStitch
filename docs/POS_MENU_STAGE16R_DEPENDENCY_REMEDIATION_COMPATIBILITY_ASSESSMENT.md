# Stage 16R — Dependency Remediation Compatibility Assessment

Date: 2026-12-02  
Branch: `pos-menu-integration-design-stage15`  
Baseline commit: `5cc902fae50c9382cb35ca15a3378e8fa538bcb3`  
Audit evidence: Stage 16Q artifact from workflow run `46889332327`.

## Purpose

Translate the Stage 16Q npm audit findings into a code-aware remediation sequence without changing runtime dependencies before compatibility can be tested. This is an assessment and release gate, not a package upgrade.

## Confirmed dependency tree

The PR branch package manifest declares:

- `jspdf: ^2.5.2`
- `jspdf-autotable: ^3.8.4`
- `xlsx: ^0.18.5`
- `vite: ^5.4.1`
- `@vitejs/plugin-react: ^4.3.1`

The audited lockfile resolved:

| Package | Resolved version | Directness |
|---|---:|---|
| jsPDF | 2.5.2 | Direct |
| jsPDF-AutoTable | 3.8.4 | Direct |
| DOMPurify | 2.5.9 | Transitive via jsPDF |
| Vite | 5.4.21 | Direct dev dependency |
| esbuild | 0.21.5 | Transitive via Vite |
| SheetJS `xlsx` | 0.18.5 | Direct |

## Source-level impact map

The PR branch source was inspected:

1. `src/App.jsx`
   - Imports `xlsx`, `jspdf`, and `jspdf-autotable`.
   - `exportXLSX` uses `XLSX.utils.json_to_sheet`, `book_new`, `book_append_sheet`, and `writeFile`.
   - PDF export constructs `new jsPDF()` and calls `autoTable(...)`.
   - These are user-facing report export paths; regression coverage is required before changing either PDF dependency.
2. `src/POSMenuStagingPreview.jsx`
   - Imports `xlsx`.
   - Parses uploaded workbook bytes with `XLSX.read(buffer, { type: "array", raw: false })`.
   - Converts the selected worksheet with `XLSX.utils.sheet_to_json(..., { defval: "", raw: false })`.
   - This is an input parsing path; malformed or untrusted workbook handling must be covered before changing the parser.
3. `vite.config.js`
   - Uses `vite` and `@vitejs/plugin-react`.
   - Vite major upgrade must be coordinated with the React plugin version and current configuration.

## Advisory-to-surface mapping

| Finding | Severity | Affected package | Surface / practical concern |
|---|---|---|---|
| GHSA-7x6v-j9x4-qf24 and other jsPDF advisories | Critical aggregate | jsPDF 2.5.2 | PDF generation/parser/plugin attack surface; keep untrusted content out of executable PDF features and validate all exported text |
| jsPDF-AutoTable advisory range includes 3.8.4 | High | jsPDF-AutoTable 3.8.4 | PDF table rendering; upgrade is a major version |
| DOMPurify advisories through 3.4.16 | Moderate aggregate | DOMPurify 2.5.9 | Transitive sanitizer dependency pulled through jsPDF |
| Vite advisories through 6.4.3 | High aggregate | Vite 5.4.21 | Development/build tooling; development server exposure is especially relevant when the server is reachable by untrusted network clients |
| GHSA-67mh-4wv8-2f99 | Moderate | esbuild 0.21.5 | Vite development server request/response exposure; avoid exposing the dev server to untrusted networks until remediated |
| GHSA-4r6h-8v6p-xvw6 and GHSA-5pgg-2g8v-p4x9 | High aggregate | xlsx 0.18.5 | Spreadsheet parsing/export; prototype pollution and ReDoS advisories; npm audit reports no available fix |

The exact advisory URLs and affected ranges are preserved in the Stage 16Q audit JSON artifact. Severity counts are aggregate npm audit package counts, not a count of individual GHSA records.

## Remediation decision

### Priority 0 — Contain exposure while upgrade work is prepared

- Do not expose the Vite development server to public or untrusted networks.
- Do not treat browser-side spreadsheet parsing as a trust boundary.
- Do not enable PDF features that execute embedded JavaScript or accept raw PDF object/plugin instructions from untrusted input.
- Treat uploaded workbooks as untrusted input; keep parsing client-side and avoid sending their contents to external services unless separately approved.

These are operational precautions, not a substitute for patched dependencies.

### Priority 1 — PDF dependency pair

The audit indicates jsPDF 4.2.1 and jsPDF-AutoTable 5.0.9 as fixes, both major-version changes from the current resolved versions.

Required isolated test cases before adoption:

- Existing report export still downloads a valid PDF.
- Header, body rows, column order, numeric formatting and table styling remain correct.
- Empty datasets and long text do not break layout.
- Unicode and Indian currency text render correctly where currently supported.
- Export filenames and multi-page tables remain correct.
- No new PDF JavaScript, AcroForm or arbitrary object functionality is introduced.

Do not upgrade one package independently without verifying the pair's peer/API compatibility.

### Priority 2 — Vite and React plugin pair

The audit indicates Vite 8.4.1 as the fix for the Vite/esbuild findings. Current plugin is `@vitejs/plugin-react ^4.3.1`; do not assume it is compatible with Vite 8.

Before changing either package, verify the official peer dependency range, supported Node versions, and Vite configuration migration requirements. Then test:

- Clean `npm ci`.
- `npm run test:auth-role-resolution`.
- `npm run build`.
- Recovery multi-page entry output.
- Preview server startup and static asset paths.
- No unintended changes to the existing Store/Sales/Inventory application bundle.

### Priority 3 — Spreadsheet parser decision

npm audit reports no fix for `xlsx@0.18.5`. Do not use `npm audit fix --force` and do not assume a package with a similar name is an official or compatible replacement.

Before selecting a replacement or alternate maintained distribution, verify provenance, license, maintenance status, browser compatibility, supported formats, security advisories, and compatibility with the current `read`, `sheet_to_json`, `json_to_sheet`, workbook, and `writeFile` APIs.

Required test fixtures: valid XLSX, valid CSV if supported, empty workbook, missing worksheet, malformed workbook, large workbook, formula cells, duplicate headers, blank cells, and adversarial workbook input. Use synthetic fixtures only.

## Execution gate

No dependency changes are made in this stage because the current environment does not provide a full local repository checkout with installed dependencies for compatibility testing. The prior CI build validates the current baseline, not proposed major upgrades.

Next implementation stage should handle one dependency family at a time on this feature branch, preserve the current lockfile until a tested replacement is ready, and attach:
- exact manifest and lockfile diff,
- peer dependency / engine compatibility evidence,
- clean install result,
- Auth unit test result,
- build result,
- PDF and spreadsheet regression results,
- fresh npm audit JSON.

## Scope preserved

No runtime code, package manifest, lockfile, Supabase production schema/policies/functions, Auth users/roles, inventory records, POS menu data, or business transactions were changed. No staging resources, deployment, or PR merge were performed. Existing Sales module and central Store Manager routing remain unchanged.

PR #15 remains draft and unmerged pending Owner review and required gates.
