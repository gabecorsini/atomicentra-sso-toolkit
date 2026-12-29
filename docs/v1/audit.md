# Codebase audit

**Decision.** Keep one Next.js app and stabilize the Entra test workflows before
promoting the V1 baseline. Staging has enough protocol coverage to build on.
The remaining risks are at setup, data retention, test isolation, and deployment
boundaries.

## Baseline and coverage

| Evidence | Observation |
| --- | --- |
| GitHub production branch | `main` at `3216a1a`. GitHub records a successful Vercel status for this commit. |
| GitHub candidate branch | `staging` at `77ac57e`. It includes workspace sign-in, the lab, and the December review fixes. GitHub records a successful Vercel status. |
| Repo and change inventory | 204 tracked files at the staging baseline. The branch-to-branch diff touches 85 files. Review covered entry points, trust and data flows, runtime services, lifecycle jobs, migrations, UI composition, tests, and CI/release configuration. |
| Architecture review status | #16–20 are closed with fixes on staging. #21 remains open. The synthetic restore rehearsal passes through CI, and hosted recovery and live rotation require operator and cryptographic review. |
| Deployment controls | The staging rules API returned HTTP 403 with a GitHub plan requirement. The deployment API returned HTTP 403 for this integration. The observed Vercel statuses establish build outcomes. Verify approval controls in the dashboards. |
| Public response sample | The production login response advertised HSTS. A single public response cannot establish authenticated cache, CSP, or framing policy. |
| Local verification | See the verification results below. Tests use disposable storage and synthetic providers. |
| Hosted verification | Current service configuration, database migration state, invoices, quotas, cron logs, backup inventory, and live protocol behavior require operator evidence. Staging sign-in acceptance remains tracked separately. |

[Production commit](https://github.com/gabecorsini/atomic-Entra-SAML-OIDC-testkit/tree/3216a1a) · [Staging commit](https://github.com/gabecorsini/atomic-Entra-SAML-OIDC-testkit/tree/77ac57e) · [Review fix](https://github.com/gabecorsini/atomic-Entra-SAML-OIDC-testkit/pull/23) · [Recovery issue](https://github.com/gabecorsini/atomic-Entra-SAML-OIDC-testkit/issues/21)

## Findings and release work

| ID | Priority and area | Current evidence | Exit condition |
| --- | --- | --- | --- |
| A01 | P0 · Release control | PR verification runs on both targets, and GitHub reports a plan restriction for branch rules. Vercel publishes Git status. An enforced approval-to-deployment chain is unverified. | Demonstrate a failed or unapproved candidate cannot change staging or production. Record the approved commit, migration evidence, checks, and deployer. |
| A02 | P0 · Raw identity evidence | The SAML ACS passes raw response data for successful member runs into attempt storage. Inspector decodes stored SAML XML. Claims are also retained in sessions and attempts. The retention job deletes old attempts after seven days when cron runs. | Limit persisted evidence by flow. Remove routine member raw payloads, test owner deletion and retention, and review existing records with the operator. |
| A03 | P0 · SAML upgrade | The staged request builder applies `signRequests`, which defaults to true. SAML setup save payload omits the switch. Existing provider configurations may need the SP certificate before sending signed requests. | Replay an existing setup on an upgraded database. Expose the setting and give a clear fix when metadata requires signing. Prove signed, unsigned-if-allowed, and encrypted tests. |
| A04 | P0 · Environment readiness | The DB module falls back to a local SQLite file. Current staging requires 0006 and 0007. The docs describe both migrations and earlier schema-push installations. | Add hosted configuration/schema checks before traffic, verify environment isolation, and migrate a representative previous-schema copy with existing data. |
| A05 | P0 · Backup and clean rollback | The wrapping-key rehearsal uses synthetic rows. Legacy encryption uses independent key values without a version selector. Saved profiles can also contain encrypted OIDC secrets. | Restore a matching hosted backup and key set to isolated storage, verify both encrypted data types and profiles, and document the timed rollback decision. |
| A06 | P1 · Unify setup | OIDC maintains both `/oidc` and `/oidc/setup` implementations. Setup, lab, inspector, history, and workspace member results each encode portions of the workflow. | One editor per protocol, shared verified-result layout, legacy route compatibility, and one obvious path from setup to retest. |
| A07 | P1 · Separate experiments from privileges | Profile activation overwrites the protocol's current configuration and bumps workspace policy. Real admin access requires a verified matching role, successful required rules, and a local assignment. Group overage is displayed as evidence. | An experimental group-to-role mapping can change the test experience without changing owner/admin rights or live member configuration. Show why a decision was made. |
| A08 | P1 · Mobile and accessibility | Mobile navigation exists. Its overlay lacks visible focus-management and Escape handling in the component. History uses a 640 px table and the lab uses dense forms and JSON output. | Complete run, result, and history at 320 px and with a keyboard. Record focus, screen reader, and mobile-browser evidence. |
| A09 | P1 · Performance and lifecycle | Auth proxy and protected handlers can both resolve a workspace session. Callbacks add several evidence writes. Recent history is bounded, while cleanup loads every workspace joined to an owner and filters warning candidates in application code. | Baseline latency, data growth and cron duration. Inspect query plans before indexing, move warning selection and bounds into the query, and measure before removing calls. |
| A10 | P1 · Security boundary verification | Server-side workspace checks, protocol verification, OAuth correlation, public HTTPS egress controls, and bounded SAML body parsing exist. Same-origin checks depend on forwarded host behavior. Most regression coverage runs without the hosted edge. | Verify authority binding, headers, cookies, egress, cache, and protected mutation behavior through the deployed edge with synthetic data. |
| A12 | P0 · Production-branch dependency drift | A fresh audit of the main lockfile fails the high threshold. It reports critical Windows-specific advisories for the ESLint transitive dependency cross-spawn and low advisories for node-forge and minimatch. Staging contains the first two dependency updates. | Review an isolated dependency patch to main through the owner approval process. Keep the broader staging promotion tied to V1 acceptance. |
| A11 | P1 · Diagnostic status and history | Lab records pending, processing, rejected and verified statuses. History compresses results to pass/fail. OIDC inspection now preserves source provenance. | Show started, pending, verified, policy denied and verification failed as distinct states. Compare source-tagged claims and show missing legacy evidence. |

Source anchors for the findings follow.
[Evidence storage](../../lib/test-evidence.ts) · [SAML ACS](../../app/sp/%5BworkspaceId%5D/saml/acs/route.ts) · [SAML setup](../../app/saml/setup/page.tsx) · [Database initialization](../../db/index.ts) · [Profile API](../../app/api/lab/profiles/route.ts) · [Access decision](../../lib/workspace-sso.ts) · [Shell](../../components/AppShell.tsx) · [History](../../components/HistoryTable.tsx) · [Cleanup](../../app/api/cron/workspace-cleanup/route.ts) · [Same origin](../../lib/csrf.ts) · [CI](../../.github/workflows/verify.yml)

## Behavioral inventory

- **Sign-in and ownership.** GitHub OAuth creates or recovers a workspace.
  Staging includes feature-flagged Resend magic links, DNS-verified workspace
  discovery, and delegated owner assignment. Keep GitHub as the V1 owner entry
  and recovery path. Inventory linked accounts before legacy cleanup.
- **Federation.** Entra SAML metadata and SP-initiated requests lead to the ACS,
  which verifies trust, correlation, time, audience, and recipient. Encryption
  uses the workspace cert and private key. OIDC discovers the provider, starts
  a code transaction with PKCE and nonce, validates the result, and records ID
  token and optional UserInfo sources. GCC High URLs and generic issuer
  configuration are present on staging with live compatibility pending.
- **Diagnostics.** The public browser decoder labels parsed input as unverified.
  Server tests produce verified evidence, configured claim rules, and
  failure categories. Session elevation uses trusted claims and local policy.
- **Persistence and operations.** Turso/libSQL holds Auth.js and workspace data.
  Upstash supplies distributed limits with bounded local fallback. Vercel cron
  cleans up data and submits inactivity warnings through Resend. The release
  workflow creates private and community drafts using separate credentials.
- **Build and testing.** GitHub Actions installs the Node 24 lockfile, checks
  lint and dependency advisories, applies fresh migrations, builds and traces
  the SAML validator, and exercises signed fixtures, lab APIs, operations
  regressions, and synthetic restore. Checked-in browser E2E and a hosted
  migration upgrade and recovery gate are absent. Review older probe scripts
  before use because some connect to the configured database and print evidence.

## Verification results

At staging `77ac57e`, a clean `npm ci`, lint, audit at the high threshold,
and `npm test` passed. The latter verified schema snapshots, fresh
migrations, the production build, the packaged SAML validator, signed
SAML and OIDC fixtures, lab APIs, email and limiter handling, credential
cleanup fixtures, and synthetic key recovery. npm reported one low-severity
transitive minimatch advisory and deprecation notices for tooling and mail
packages. Track dependency maintenance and disposition before release.
[Minimatch advisory](https://github.com/advisories/GHSA-3924-r96c-gp9w)

A separate read-only audit of the production branch lockfile confirmed that it
still fails the high-severity threshold. Risk to hosted runtime depends on
actual dependency usage, platform, and deployment configuration.

The audit used the current staging implementation, the production diff, the
prior architecture review, GitHub status evidence, and a public response
sample. Hosted invoices, production database state, live federation and
mobile rendering still require operator or test-tenant verification.
