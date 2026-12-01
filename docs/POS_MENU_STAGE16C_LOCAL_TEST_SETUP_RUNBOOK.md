# InvotelStitch Stage 16C — Local Test Setup Runbook

Date: 2026-12-01
Repository: `snscgudapati9/InvotelStitch`
PR: #15
Branch: `pos-menu-integration-design-stage15`

## Purpose

Prepare a repeatable, no-hosted-Supabase-project-cost route for local-only database, Auth, RLS, and application regression testing. This runbook is preparation guidance; the local stack and test matrix have **not** been executed in this environment.

## Required machine setup

- Git.
- Node.js compatible with the project; Stage 16B observed Node.js v22.16.0.
- npm.
- Supabase CLI installed using the current official installation instructions.
- Docker Desktop (or another currently supported Docker-compatible runtime) installed, running, and with sufficient disk space for Supabase service images.
- A terminal and browser.
- No production database password, production service-role key, or production Auth credentials are needed for local-only testing.

Official references:
- Supabase local development workflow: https://supabase.com/docs/guides/local-development/cli-workflows
- Supabase CLI installation: https://supabase.com/docs/guides/local-development/cli/getting-started
- Supabase CLI reference: https://supabase.com/docs/reference/cli/introduction

## Step 1 — Get the exact PR branch

Run from a new working directory:

```bash
git clone --branch pos-menu-integration-design-stage15 --single-branch https://github.com/snscgudapati9/InvotelStitch.git
cd InvotelStitch
git status --short --branch
git log -1 --oneline
```

Confirm the checked-out branch is `pos-menu-integration-design-stage15`. Record the commit SHA. Do not work on the default branch for this test run.

## Step 2 — Inspect before starting Supabase

```bash
node --version
npm --version
supabase --version
supabase --help
git status --short
```

Inspect whether the repository already contains:
- `supabase/config.toml`
- `supabase/migrations/`
- `supabase/seed.sql`
- `supabase/tests/`

**Do not run `supabase init` over an existing Supabase directory.** If the config or migration directory is missing, stop and review the repository history and migration provenance before generating anything. Do not fabricate a baseline from memory.

Review every migration in timestamp order before applying it. Identify dependencies on remote extensions, secrets, external services, production-only settings, and any SQL that assumes existing production data. If any migration is unclear or unsafe for an empty local database, mark the affected tests BLOCKED and resolve the migration source first.

## Step 3 — Install app dependencies

Use the repository's committed lockfile if one exists:

```bash
npm ci
```

If there is no committed npm lockfile, do not silently generate and commit one as part of test setup; use `npm install` only in the disposable working copy and record that the dependency tree was not lockfile-reproducible.

## Step 4 — Start only the local Supabase stack

First verify Docker is running. Then, only after confirming the existing `supabase/config.toml` and migration chain are reviewed:

```bash
supabase start
supabase status
```

Use only the local URLs and local keys printed by `supabase status`. Configure a temporary local-only environment file if the app needs it; do not copy any production secrets. Keep local environment files out of Git.

**Never run** `supabase link`, `supabase db pull`, `supabase db push`, `supabase db reset --linked`, or commands with a production project ref/password during this local-only test path. Do not point the local app at `https://oirbxzjgsnbnzociqzqq.supabase.co`.

## Step 5 — Local migration and fixture gate

Only after migration review, use the local stack. A local `supabase db reset` is destructive to that local database; run it only when the local target is positively confirmed. It must never be run with `--linked` or a remote database URL.

Create or use synthetic local-only fixtures for:
- OWNER test identity (synthetic; not a real staff account)
- one central STORE_MANAGER test identity
- DEPT_A and DEPT_B test users
- CASHIER_A and UNASSIGNED test users
- synthetic departments, inventory, indents, PO/GRN, vendor payments, POS orders and stock-count records

Do not dump, copy, or import production business rows, staff personal data, passwords, JWTs, or API secrets. If local Auth test users are needed, create them only in the local Auth instance and use disposable credentials.

## Step 6 — Run checks and capture evidence

Run the repository's existing scripts after confirming their expected inputs:

```bash
npm run test:auth-role-resolution
npm run test:pos-menu-staging -- <path-to-reviewed-test-csv>
npm run build
```

The POS menu validator must use a reviewed fixture, not an unapproved live menu export. Record the exact command, commit SHA, date, exit code, and output. Then execute the Stage 15Z database/RLS matrix against the local stack and record each case as PASS, FAIL, or BLOCKED with evidence.

Regression gates:
- Existing Sales module remains functional.
- Existing inventory data is not overwritten or remapped.
- Exactly one central Store Manager serves indents from all departments.
- Department A cannot access Department B's restricted data.
- POS selling menu remains PREPARE_ONLY and inactive until separate approvals.
- No production data, roles, users, or settings are changed.

## Step 7 — Stop local services

When finished:

```bash
supabase stop
```

This stops the local stack; it does not deploy or modify the hosted production project. Preserve test logs outside the repository if they contain sensitive local credentials, and redact tokens/keys before sharing evidence.

## Stop conditions

Stop and report BLOCKED if:
- Docker or the CLI is unavailable.
- Supabase config/migrations are missing, out of order, or not understood.
- A migration requires production data or remote credentials.
- Any command appears to target a linked/remote project.
- Tests would require real staff identities or production transactions.
- A security test fails or cannot prove its expected allow/deny result.

## Current execution status

- Runbook committed as documentation only.
- This environment does not have Docker, Supabase CLI, or a repository checkout, so no local stack, migrations, Auth users, database fixtures, or Stage 15Z tests were executed.
- No hosted staging project/branch was created and no cost was incurred.
- No production schema, roles, Auth users, policies, grants, or business data were changed.
- PR #15 remains draft and unmerged. A successful frontend deployment check does not prove local database/RLS/Auth acceptance.

## Release gate

Do not merge or deploy the PR to production until the local or separately approved staging test evidence is reviewed, all required cases pass, and the Owner explicitly approves release.
