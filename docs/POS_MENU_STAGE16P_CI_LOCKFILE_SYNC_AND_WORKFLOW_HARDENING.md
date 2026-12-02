# Stage 16P — CI Lockfile Synchronization and Workflow Permission Hardening

## Execution evidence
- GitHub Actions run `46881338515` (run 12) checked out the PR feature branch at commit `203d26076394277c32c2501b86a373c11c0d23f7`.
- `npm install --package-lock-only --ignore-scripts`: passed.
- `npm ci`: passed.
- `npm run test:auth-role-resolution`: passed, 8 tests / 0 failures.
- `npm run build`: passed; Vite built 2,516 modules. The build emitted a large-chunk warning for the 1,558 kB main bundle.
- Lockfile artifact upload: passed; artifact ID `15601319821`.
- The final bot commit/push step failed because the PR branch advanced after the workflow checkout. Git rejected the push as non-fast-forward. No force-push or overwrite was attempted.

## Lockfile reconciliation
- Re-fetched the current PR branch `package-lock.json`.
- Confirmed the root dependency entry includes `@supabase/supabase-js: ^2.86.0`.
- The current branch lockfile therefore contains the Supabase dependency that was missing in the earlier preflight.
- Current lockfile blob SHA at review time: `59d0cad7cfcc08dce77cc8f227e97a36f0557056`.

## Workflow hardening
- Removed the race-prone automatic lockfile commit/push step.
- Changed workflow token permission from `contents: write` to `contents: read`.
- Kept the PR-branch checkout, lockfile regeneration, clean install, Auth unit tests, production build, and 7-day lockfile artifact upload.
- Corrected and verified the PR base-branch filter: `supplier-invoice-variance-approval-stage14`.
- Workflow updates committed on the PR branch:
  - `e179a8d1d9124b12b7359dd08ba8adf8e801afe1` — read-only workflow and removal of auto-push.
  - `d00641be9c0a87f54dc4882e7872029ff29611fc` — corrected base-branch filter.

## Dependency advisory
- npm reported 6 dependency vulnerabilities during lockfile regeneration/install: 2 moderate, 3 high, 1 critical.
- No `npm audit fix`, forced upgrades, or dependency removals were run. Review the detailed advisory paths and compatibility impact before changing versions.

## Remaining verification
- Vercel status for current PR head `d00641be9c0a87f54dc4882e7872029ff29611fc` was pending at the time of this report.
- No GitHub Actions run was yet associated with that latest workflow-hardening commit when checked.
- A prior run on the intermediate head was marked `action_required` with no jobs returned; it is not counted as a pass.
- The successful run above proves the checked-out revision's clean install, eight pure Auth role-resolution tests, and Vite build. It does not prove database/RLS/Auth integration, browser E2E, or production readiness.

## Safety
- No production Supabase schema/data, Auth users, roles, policies, RPCs, or business records changed.
- No POS menu rows imported or activated.
- Existing Store, Sales, inventory, and central Store Manager workflow were not modified by this stage.
- PR #15 remains open, draft, and unmerged. No deployment or merge was performed.
