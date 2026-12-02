# Stage 16G — Supabase Dependency Usage and Lockfile Remediation Assessment

Date: 2026-12-02
Branch: `pos-menu-integration-design-stage15`

## Objective

Determine whether the missing `@supabase/supabase-js` lockfile entry can safely be resolved by removing the dependency, or whether it is genuinely required by the current branch.

## Source inspection

The following exact branch files were inspected through GitHub:

- `src/supabaseClient.js` imports `createClient` from `@supabase/supabase-js` and constructs the browser Supabase client.
- `src/auth/AuthProvider.jsx` imports the shared client and calls Supabase Auth session APIs.
- `src/auth/AuthLogin.jsx` imports the shared client and uses `signInWithPassword`.
- `src/auth/AuthPasswordRecovery.jsx` imports the shared client and uses password recovery/session APIs.
- `package.json` declares `@supabase/supabase-js: ^2.86.0`.

## Finding

**Do not remove the dependency to make the manifest match the lockfile.** The source has direct imports through the shared client and Auth components. Removing the dependency would break the intended authentication code at build/runtime.

The lockfile root entry has seven dependencies while package.json has eight, and the lockfile contains no `node_modules/@supabase/supabase-js` package entry. This is a confirmed manifest/lockfile mismatch.

## Safe remediation decision

Regenerate `package-lock.json` using npm from the complete repository checkout, with the current `package.json` unchanged. Review the resulting lockfile diff and verify the resolved Supabase JS package and its transitive dependencies before committing.

Commands for a connected development environment:

```bash
npm install --package-lock-only
npm ci
npm run test:auth-role-resolution
npm run build
```

Do not hand-author package integrity hashes or transitive dependency records. Do not remove Supabase from the manifest as a shortcut.

## Execution boundary

This stage was a read-only source/dependency usage assessment. No repository source or lockfile was modified. npm cache inspection in the available execution environment found no cached `@supabase/supabase-js` package, so a trustworthy lockfile regeneration could not be completed offline.

## Remaining gates

- Regenerate and review the lockfile in a connected checkout.
- Run clean `npm ci`.
- Run Auth unit tests and production build.
- Run POS fixture validation only when the approved 420-row staging CSV is supplied.
- Keep PR #15 draft and unmerged; do not change production Supabase data/schema/Auth.
