# Findings register

All source anchors refer to the private review baseline at commit `3216a1ad536fb27974a30f3afa6a02eb45c7b36f`. Confidence describes the observed mechanism. Impact requiring database access, edge behavior or specific provider behavior is conditional.

| ID | Classification | Security severity / planning priority | Confidence | Status |
|---|---|---|---|---|
| SEC-01 | Protocol enforcement defect | Medium / P0 | Confirmed in source and installed library | Fixed ([PR #8](https://github.com/gabecorsini/atomicentra-sso-toolkit/pull/8)) |
| SEC-02 | Credential minimization design weakness | Medium / P0 | Confirmed persistence path | Fixed (GitHub OAuth tokens no longer retained; stored tokens purged) |
| SEC-03 | Availability control defect | Medium / P1 | Confirmed decision ordering | Fixed ([PR #8](https://github.com/gabecorsini/atomicentra-sso-toolkit/pull/8)) |
| LAB-01 | Diagnostic correctness defect | Product P1 | Confirmed | Open/planned |
| OPS-01 | Lifecycle reliability defect and logging weakness | Reliability P1 / disclosure Low | Confirmed | Fixed ([PR #8](https://github.com/gabecorsini/atomicentra-sso-toolkit/pull/8)) |
| ARC-01 | Key recovery design weakness | Architecture P1 | Confirmed envelope format, recovery unverified | Open/planned (versioned key envelope + rotation) |

### SEC-01 · Require the response promised by the OIDC transaction

`app/sp/[workspaceId]/oidc/initiate/route.ts:50–56` limits member initiation to code and openid. Callback lines 76–91 pass state, nonce and verifier without requiring code. Installed openid-client v5 `lib/client.js:473–532` makes the response-type check optional and has a verified front-channel token return path before code exchange. A valid signature, correct claims and browser correlation still matter. The implementation cannot promise that every successful member login used a token exchange with PKCE. No account takeover established. Enforce the allowed success parameter shape and expected response type, while preserving provider error handling. Confining alternate flows to a separate diagnostic mode costs more and needs separate transport/validation coverage. Test ordinary code, provider denial, unexpected success shapes and zero session issuance on rejection. Review staged request controls and legacy response-type configurations first.

### SEC-02 · GitHub sign-in persists a provider access token

`auth.ts:10–29` supplies the GitHub provider and default Drizzle adapter with no account field override. `db/schema.ts:16–37` declares token columns. Installed Auth.js core `lib/utils/providers.js:92–102` selects access_token and the SQLite adapter `lib/sqlite.js:146–148` inserts account fields. The provider requests profile/email scope. No subsequent production GitHub API consumer was found. A reader of the account store or its backup could acquire a still-valid GitHub credential within its issued scope. This is independent of workspace GCM encryption. Minimize fields at provider account mapping after sign-in, preserve provider/account ID and linking, inventory existing rows by count only, plan authorized removal and backup expiry. Encrypting retrievable tokens is justified only for a documented API use. Run synthetic account link, returning owner and recovery tests and assert null credential fields. Senior review before any migration. No database contents examined.

### SEC-03 · A timeout can supersede a known rate-limit denial

`lib/ratelimit.ts:88–103` tests either Upstash timeout before either explicit rejection. Local buckets can allow a request already denied by the other distributed dimension. Local state is bounded but independent on each instance. Preserve a known denial first, then choose the fallback for genuinely unknown decisions. Compare strict 503 on unavailable limits with the current local continuity policy; the former increases outage impact. Verify both permutations of timeout/deny, timeout/allow, missing configuration, exceptions and known success. Review proxy header assumptions on staging, which already has a client-IP helper. No rate or cost estimate for production is inferred.

### LAB-01 · Inspector loses the origin of claims

`app/sp/[workspaceId]/oidc/callback/route.ts:82–94,135–150` merges UserInfo over ID token fields only for diagnostics. `app/inspector/page.tsx:605` passes that record and an empty header to a decoded-token view. Same-name values can be attributed to the wrong source. Member policy uses ID token claims. Store source-tagged evidence and select the rule input explicitly. Mark historical records as mixed/unknown. Alternative: relabel existing output as a merged view immediately, sacrificing reconstruction. Test conflicting synthetic values, absent UserInfo and old rows, and confirm unchanged member decisions. Align with staging profiles and comparisons before changing schema.

### OPS-01 · Cleanup can record an unsuccessful warning as sent

`lib/email.ts:sendWorkspaceWarningEmail` awaits Resend without checking its result. Installed Resend `dist/index.mjs:1071–1123` returns an error object for failed HTTP delivery requests. `app/api/cron/workspace-cleanup/route.ts:67–87` then stamps warningEmailSentAt and increments the count. The exception path logs email and error object. An owner can lose the retry opportunity before inactivity deletion. Require API acceptance before stamping, report counts and sanitized error classes. Acceptance does not prove inbox delivery. Keep the retryable daily job or add an outbox if concurrency/volume warrants it. Test failure then success on separate cron runs, recipient redaction, expiry boundary and duplicate invocations. Any decision to delay deletion until warned changes retention policy and needs explicit product review.

### ARC-01 · Wrapping keys have no versioned recovery path in the envelope

`lib/crypto.ts:7–67` uses one environment key per purpose and stores IV, tag and ciphertext. `app/api/workspace/rotate-cert/route.ts:POST` replaces a workspace certificate; it does not rewrap stored credentials. Replacing an environment key alone makes existing ciphertext unreadable. Maintain a tested encrypted backup/key restore procedure first. Introduce a versioned read-old/write-new envelope and bounded resumable rewrap for routine rotation. Managed KMS buys auditing at added cost and dependency. Validate mixed-version reads, tamper rejection, interrupted rewrap and rollback with synthetic rows. Existing operator procedures were unavailable.

### Positive controls

- **POS-01 · Isolation.** `lib/workspace-sso.ts:readWorkspaceLogin` binds the lookup to workspace, revision, provider, expiry and local delegation. Existing QA exercises issuer/workspace separation and role withdrawal.
- **POS-02 · SAML trust.** `lib/workspace-saml-identity.ts:verifiedElement` consumes a signed reference verified with configured certs. ACS conditionally consumes request state. Preserve both when extracting protocol modules.
- **POS-03 · Public egress.** `lib/url-safety.ts:publicLookup/publicHttpsOptions` validates addresses used for the connection. Historical DNS time-of-check findings should not be refiled based on old QA notes.
- **POS-04 · Decoder boundary.** `components/FreeInspector.tsx` explicitly explains missing signature verification in both decoders. Keep decoded samples outside the session issuance path.
