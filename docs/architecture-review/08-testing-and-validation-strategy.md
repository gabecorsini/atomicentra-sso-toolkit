# Testing and validation strategy

Use the repository's validation contract template. Every row requires an observed outcome and a location for redacted evidence. Treat a missing environment as PARTIAL.

| Boundary | Positive case | Negative or lifecycle case | Evidence |
|---|---|---|---|
| Owner / workspace | First and returning GitHub owner; atomic provisioning | Parallel provisioning, missing workspace recovery, member cookie precedence, foreign attempt ID | Disposable DB assertions; identical missing/foreign response after scoped-query refactor |
| OIDC member | Code exchange, S256, correct nonce, signed token, expected issuer/sub | Missing expected code, malformed state, expired cookie, wrong issuer/audience/signature/nonce, stale config, rotated JWKS | Handler result, token endpoint interaction count, absence of login row on rejection |
| SAML | Trusted response/assertion variants, encrypted assertion, overlap cert | Wrong signing cert, unsigned expected element, duplicate candidate, audience/recipient/request/time mismatch, repeated callback | Verified element and one state consumption; rejected requests issue no session |
| Role / policy | Local assignment plus exact matching role, required rules pass | Role alone, assignment alone, malformed array, revoked assignment, changed policy, expired admin session | Inspect effective access via real protected endpoint after each change |
| Inspector | Two sources with conflicting display values; legacy record | Foreign workspace, decoded-only sample, missing source | No raw secrets in logs; signed evidence and user-supplied display remain distinguishable |
| Network / abuse | Public HTTPS with valid metadata, scoped limits | Nonpublic resolution, bad scheme, unavailable upstream, mixed limiter results, oversized input | Run deterministic transport and decision stubs. No public-target testing |
| Persistence / privacy | Fresh migration, previous-version upgrade and encrypted restore | Replayed migration, interrupted rewrap, failed notification, missed cron run | Counts and checksums of synthetic fixtures; verify cascade behavior in target DB |
| Browser / accessibility | Owner diagnostic and member sign-in with separate browser profiles | Cross-site SAML POST cookie, expired login, focus after error, keyboard-only inspection | Real staging/browser contract with redacted summaries |
| Operations | Expected cron acceptance, credential rotation, staged promotion | Missing secret, upstream outage, cleanup lag, rollback | Sanitized metrics and runbook exercise with operator |

Minimum release gate: clean lockfile install on CI Node 24; whitespace, lint and high-level dependency audit; migration snapshot comparison; upgrade a representative prechange database for schema changes; production build and instrumentation trace; signed fixtures; independent scrutiny and code-QA verdict. Test data and captures must use synthetic principals. Check effective HTTPS, HSTS, framing policy, CSP, cache controls on authenticated views, cookie attributes and forwarded-header behavior on the authorized staging environment. Document what is supplied by the host.

Use `npm run lint` and `npm test` for the main baseline. Compare staging's updated verify workflow and run its additional laboratory checks for staging PRs. CI's build-only database does not validate backup recovery or hosted federation. Keep migration execution, real-tenant configuration and deploy approval in their established operator gates. Review lockfile and signed-fixture behavior together on upgrades to samlify, xml-crypto, openid-client or Auth.js.
