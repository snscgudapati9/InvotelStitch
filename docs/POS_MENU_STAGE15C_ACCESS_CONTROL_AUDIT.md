# Stage 15C — Existing App Access-Control Static Audit

**Scope:** Read-only source inspection of the Stage 15 branch.  
**Result:** The current app role/PIN flow is a UI convenience gate, not verified identity or server-side authorization.  
**Safety:** No code, production data, Supabase schema, secrets, or deployment settings were changed in this audit.

## 1. Evidence from current source

Inspected `src/App.jsx` on `pos-menu-integration-design-stage15`:

- `currentRole` initializes from `localStorage["invotelstitch:currentRole"]`.
- `setCurrentRole(role)` writes the selected role back to browser localStorage.
- `ROLE_PERMISSIONS` filters visible navigation modules in the React client.
- The new POS staging module checks `currentRole !== "Owner"` in the component and hides the preview UI for other roles.
- `appPin` is loaded through `loadKey("appPin", "")`.
- `unlocked` initializes from `sessionStorage["invotelstitch:unlocked"]`; successful PIN entry sets this browser session flag.
- `loadKey` and `saveKey` use a configured Google Apps Script backend URL and browser localStorage mirror. The client sends key/value payloads to that endpoint.
- The component explicitly states its Owner visibility check is client-side and not a security boundary.

## 2. Security interpretation

| Control | Current implementation | Security conclusion |
|---|---|---|
| Role identity | Browser localStorage string | User-editable; cannot establish Owner identity |
| Module permissions | React navigation filtering | UI-only; hidden modules are not protected APIs |
| POS staging visibility | Client-side role comparison | Not sufficient to authorize future imports or approvals |
| App PIN unlock | Client-side comparison plus sessionStorage flag | Does not replace server-verified user identity |
| Data access | Browser fetches configured key/value backend | Must be separately authorized and scoped server-side |
| Write authorization | Existing app client calls backend endpoint | No verified per-user authorization contract established by this source inspection |

A visitor able to modify browser storage or client state can potentially impersonate a UI role. Do not expose privileged import, approval, activation, payment or other sensitive write operations on the basis of `currentRole`, a browser PIN flag, or hidden navigation alone.

This audit does not establish that the Google Apps Script endpoint is publicly exploitable; its deployment settings and server-side code were not inspected in this stage. Treat its access policy as **unverified**, not as proven insecure or secure.

## 3. Required security architecture before POS write features

1. Authenticate users through Supabase Auth (or another server-verifiable identity provider).
2. Resolve roles from trusted server-side records, not browser localStorage or user-editable metadata.
3. Enforce Owner-only import, review, approval and activation in database RLS/RPC or a trusted server endpoint.
4. Deny direct client writes to staging/approval tables; grant only the narrow operations needed.
5. Scope read access by authenticated role and business/branch where applicable.
6. Record actor ID, action, timestamp, batch ID and source-row identity in immutable audit records.
7. Keep service-role credentials out of browser bundles and public environment variables.
8. Verify all denial and allowed paths with role-specific integration tests in an isolated database.

## 4. Safe interim policy

Until the above controls are implemented and tested:
- POS Menu Staging remains a local CSV preview only.
- No import, approval, activation, price override or inventory mapping controls should be added to this client-only screen.
- Do not treat the Owner label in the app as proof of Owner identity.
- Do not change existing login, PIN, Google Sheets sync, Sales, Store catalogue or indent workflows as part of POS menu staging without a separately scoped review.

## 5. Explicitly not tested

- Google Apps Script deployment access settings or server-side code.
- Supabase Auth integration or JWT claims.
- Browser tampering / penetration testing.
- Database RLS behaviour in an isolated environment.
- Production database or live endpoint security.
- Browser E2E, build or deployment.

## 6. Release decision

**POS menu read-only preview:** may remain a review-only convenience UI, with its limitation clearly disclosed.  
**Any POS menu write/import/approval/activation:** blocked until server-verified identity, trusted role lookup, RLS/RPC enforcement and isolated role tests are complete.

No production changes were made.
