# Security, engineering, and release standard

## Coding rules

- Keep routes thin. Validate the request, derive the principal and workspace,
  call the protocol or domain operation, and return a typed result. Put common
  rules in shared modules. Use strict TypeScript and runtime validation for
  untrusted request, configuration, and persisted-JSON boundaries.
- Scope every private query by authorized workspace and object ID. Recheck
  ownership server-side for mutations. Deny by default. Use transactions or
  compare-and-set for one-use state, writes that invalidate authorization,
  and concurrent configuration changes. Test retries and old rows.
- Keep protocol verification, verified evidence, access policy, and rendered
  views as separate modules. Derive authority from verified, tenant-bound
  identifiers and current local grants. Evaluate sandbox roles on a separate
  policy path. Treat email, display names, decoded claims, and UserInfo as
  unsuitable for granting management authority.
- Use supported libraries and secure platform primitives. Pin CI action
  revisions and commit the dependency lock. Review provider and library
  upgrades with signed fixtures. Avoid new lint suppressions without a
  reason and a scoped follow-up.
- Use additive schema changes first. Read old and new records through rollout,
  document the upgrade and rollback boundary, and test representative data.
  Keep runtime setup separate from migration execution. Reject missing
  required hosted configuration before serving protected routes.
- Logs contain correlation IDs, stages, timings, sanitized reason codes and
  counts. Avoid stored credential values, reusable tokens, cookies, raw XML,
  email addresses, and rendered claims in logs and telemetry.

## Security requirements

| Boundary | V1 requirement |
| --- | --- |
| SAML | Restrict flow to supported SP initiation. Validate trusted signature, issuer, audience, recipient, time, source of signed claims, and one-use request correlation. Require successful decryption when enabled. Validate request-signing compatibility on upgrades. |
| OIDC | Exact issuer identity, approved public HTTPS discovery and endpoints, authorization code with state, nonce, S256 PKCE, and validated signature, audience and time. Bind client credentials to their approved token endpoint. Distinguish provider denial from verification failure. |
| App/session | TLS, secure and HTTP-only cookies, flow-appropriate SameSite behavior, bounded lifetimes, explicit sign-out, grant revocation, and independent owner recovery. Test CSRF origin validation through trusted ingress and enforce authorization at the handler. |
| Egress and abuse | Bound input size, network time and response size. Check destination and resolve public addresses at connection time. Reject unsafe redirects or enforce the same rules through each hop. Keep distributed denials authoritative. Monitor degraded operation and cap per-workspace storage and work. |
| Data and delivery | Apply the retention policy in reads and cleanup. Use encryption keys by purpose. Verify authenticated responses are private and uncached. Check HSTS, no-sniff, framing policy and a CSP compatible with the SAML callback and actual UI. Protect staging secrets from arbitrary PR code. |

## Validation matrix

| Gate | Required evidence |
| --- | --- |
| Every PR to staging or main | Clean Node 24 install, whitespace, lint and type/build checks, dependency audit, and secret scanning. Run the repository harness with fresh disposable storage and signed fixtures. Block high and critical findings. Track lower advisories with a disposition and owner. |
| Any schema, identity, provider or policy change | Upgrade a representative prior-schema fixture, validate mixed rows and rollback compatibility. Verify login without a cookie, wrong workspace, stale state, secret-free responses and logs, one-use callbacks, role-only and assignment-only denial, grant withdrawal, and owner recovery as applicable. Protocol fixtures cover valid and invalid signed input and Entra-specific configuration. |
| Core user journey | Add browser CI fixtures for successful and denied SAML and OIDC, encrypted SAML, configuration and test persona isolation, claim provenance, and mobile run/results/history. Add automated accessibility checks and manual keyboard and mobile Safari smoke. |
| Performance and operations | Measure the app portion of start and callback, DB queries and costs, and mobile result performance. Verify staging migrations, retention and cleanup, capped retries, and restore drill evidence for data changes. |
| Staging candidate | Review the exact PR revision before merge. Require green checks. The owner authorizes deployment of the tested candidate to staging. Run live tenant cases there before considering production. |
| Production candidate | Link the staging commit and live evidence, verify any production merge commit and migration target, and record rollback. Only the owner approves and deploys. Verify the deployed SHA, both live protocols, and monitored health before release notes. |

The current Actions workflow runs most of the first row, and the disposable
harness covers a subset of the second. Add secret scanning, browser and
accessibility CI, and an upgrade fixture before calling these enforced.
[Current workflow](../../.github/workflows/verify.yml) · [Verification harness](../../scripts/verify.sh)

## Approval and deployment enforcement

Where GitHub's plan supports protected private branches, require **Build and
SSO checks**, current base, and owner approval. Keep required checks on the
mergeable commit. For a sole maintainer, an independent reviewer or a separate
owner-controlled deploy approval may be needed when GitHub disallows
self-approval. A green check is evidence, while the release decision belongs
to the owner.

`vercel.json` disables Git-triggered deployments for `staging` and `main` once
the configuration lands on each branch. Pull request previews can still build.
Check the first merge's Vercel status and Deployment history for each release
branch to confirm it stayed off the live target. The current private GitHub
repository plan does not support required branch checks, so verify a green
**Build and SSO checks** run on the reviewed candidate before merging. The
owner verifies the release evidence and explicitly deploys the approved SHA
with the [operator runbook](operations.md#deployment-and-rollback). Vercel
project access controls who can initiate that manual action.
