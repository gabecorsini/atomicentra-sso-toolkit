# Current-state architecture

Baseline facts at `3216a1ad536fb27974a30f3afa6a02eb45c7b36f`, reviewed 2026-12-02. [Coverage and branch comparison](10-review-coverage-and-limitations.md).

```mermaid
flowchart LR
  Owner -->|GitHub OAuth| AuthJS
  AuthJS -->|adapter and provisioning| DB[(libSQL)]
  Browser -->|workspace ID or domain| Start[App Router initiate]
  Start -->|redirect| IdP
  IdP -->|browser POST or code redirect| Callback
  Callback -->|metadata or code exchange and JWKS| IdP
  Callback -->|verified subject and rule results| Policy
  Policy -->|opaque session digest| DB
  Callback -->|diagnostic attempt| DB
  Admin -->|session-scoped inspection| DB
  Cron -->|expiry and inactivity| DB
  Cron -->|warning| Resend
```

Next.js 16 App Router, React 19 and TypeScript share one application. Node handles crypto, HTTPS, DNS and XML. Drizzle targets SQLite via the libSQL client. `db/index.ts` falls back to a local file if no URL is set. Production hosting and cron scheduling are designed for Vercel. The repository cannot establish live bindings. Auth.js v5 beta and its adapter own GitHub OAuth and seven-day owner sessions. `lib/workspace-provisioning.ts:ensureOwnedWorkspace` creates keys and batches conditional workspace/config inserts. Session refresh resolves the owned workspace server-side.

`proxy.ts` filters dashboard, inspector, settings and configuration routes. `workspaceAdminAuth` gives the member cookie precedence and rechecks the session and local assignment. Owner-only writes independently check the principal. `app/settings/workspace-access/page.tsx` server actions look up ownership again. Domain TXT registration maps a human-readable sign-in key to a workspace. Member identity uses workspace, protocol, issuer and subject, backed by a unique index. Friendly names are mutable display data.

Each `app/sp/[workspaceId]` route resolves the relevant workspace configuration. Admin tests require workspace-scoped initiation. Public member sign-in checks policy. SAML stores browser-bound request state and accepts a cross-site POST. OIDC authenticates a short-lived cookie carrying state, nonce, verifier, mode and revision. Both call `runAssertions` then branch by mode. Diagnostics persist attempts. Member outcomes create a separate session record, including short-lived denied results with no member. A valid callback does not by itself grant administrative access.

`lib/workspace-sso.ts:createWorkspaceLogin/readWorkspaceLogin` batch member upsert and login, store only a digest of the random member bearer, and enforce expiry, policy revision, provider enablement and current assignment on read. Session lifetimes are 5 minutes for denied results, 15 minutes for role-matched sessions and 8 hours otherwise. A fresh token is issued and the previous member login is revoked on successful replacement. Owner database sessions use the adapter's separate bearer representation.

`lib/crypto.ts` encrypts client secrets and SP private keys with separate environment keys and AES-256-GCM with fresh 96-bit IVs. The owner cert rotation route batches immediate replacement and revision change. IdP cert trust comes from configured metadata. Domain verification supplies no signing keys. Drizzle migrations 0000–0005 define identity, configurations, rules, request state, members, sessions and history. Request-path DDL still installs replay indexes. Foreign-key cascades express lifecycle intent. Physical database access is service-wide.

Rules support required/optional expectations, aliases for SAML names, and bounded RE2 patterns. Source IP, claims, rule results and diagnostic SAML responses can be stored. Member snapshots contain claims and rule results. Daily bearer-protected cron deletes seven-day attempts, expired member sessions and 45-day inactive workspaces. Warnings start at day 30. Raw artifacts are sensitive even when the display is legitimate.

`.github/workflows/verify.yml` uses pinned actions, Node 24, a lockfile install, whitespace/lint, high-severity dependency audit and disposable migration/build/SSO checks. The release workflow creates drafts from main after explicit dispatch. Staging preview acceptance and deployment approval belong to the mission workflow. Automated checks alone do not attest to either.
