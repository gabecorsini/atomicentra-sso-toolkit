# Architecture and infrastructure

## Runtime diagram

```mermaid
flowchart LR
  Browser["Tester or owner browser"]
  DNS["DNS and TLS for stable origins"]
  App["Vercel · Next.js web app"]
  Entra["Microsoft Entra · SAML and OIDC"]
  GitHub["GitHub OAuth"]
  Turso["Turso · libSQL"]
  Redis["Upstash · distributed limits"]
  Mail["Resend · optional mail and warnings"]
  Cron["Vercel Cron"]
  Browser --> DNS --> App
  Browser <-->|"Redirects and SAML POST"| Entra
  Browser <-->|"Owner OAuth"| GitHub
  App <-->|"Metadata, discovery, JWKS, code exchange"| Entra
  App <-->|"Owner code exchange"| GitHub
  App <-->|"Sessions, settings, attempts"| Turso
  App --> Redis
  Cron --> App
  App --> Mail
```

Entra's SAML response goes through the user's browser to the ACS. OIDC
redirects the browser to the callback, and the application exchanges the code
server-side. GitHub OAuth identifies the workspace owner. Workspace identity
and management identity use different session paths.

```mermaid
flowchart TD
  Entry["Workspace test link"]
  Start["Protocol start binds workspace and state"]
  Callback["ACS or OIDC callback"]
  Verify["Protocol verification"]
  Evidence["Source-tagged diagnostic evidence"]
  Policy["Workspace access policy"]
  Session["Member session or denial"]
  Inspector["Result and history"]
  Persona["Proposed sandbox role experience"]
  Entry --> Start --> Callback --> Verify
  Verify --> Evidence --> Inspector
  Verify --> Policy --> Session
  Evidence --> Persona
```

## Delivery and environments

```mermaid
flowchart LR
  PR["Feature PR"]
  CI["GitHub Actions verification"]
  Gate["Owner approval and exact commit"]
  Stage["Staging deployment and live tests"]
  Promote["Promotion PR and fresh CI"]
  Prod["Owner deploys production"]
  Notes["Prepare private and community drafts"]
  PR --> CI --> Gate --> Stage --> Promote --> Prod --> Notes
```

The delivery diagram is the target control model. Current GitHub status confirms
Vercel built the two branch baselines. Verify branch mapping, settings and
deployment restrictions with the owner before treating them as enforced.

| Environment | Data and credentials |
| --- | --- |
| Local and CI | Disposable SQLite, generated keys and mock federation. CI receives no hosted runtime secrets. |
| Preview | Synthetic integrations and disposable or isolated storage. Use access protection. Prevent untrusted PRs from accessing real credentials. |
| Staging | Stable canonical domain, own database and Redis namespace or instance, distinct GitHub callback and Entra registrations, and keys independent from production. Test identities only. |
| Production | Public canonical domain with production-only data, secrets, callbacks and keys. Owner-controlled deploy and backup access. |

Keep one application and one codebase on Vercel. Co-locate the hosted app and
Turso write region where practical. Keep Turso while query costs and recovery
are acceptable, Upstash for distributed limiting, and Resend for the existing
warning flow if used. A single VM with local SQLite and backups could reduce
vendor count but transfers TLS, patching, availability, and recovery to one
operator. Reconsider only after measuring sustained overages or restore gaps.
A managed PostgreSQL migration has a larger operational and schema cost and
needs a demonstrated requirement.

## Monthly ceiling

These are budget envelopes in USD, subject to actual account plan, usage,
taxes, and domain renewal. Verify terms and invoices before committing.

| Service | Monthly allocation | Control |
| --- | ---: | --- |
| Vercel | 25 | Confirm single-seat plan eligibility, set spend alerts and caps where supported, avoid deploys for irrelevant branches, watch invocations and transfer. |
| Turso | 10 | Track rows read/written, storage, backups and restore features. Confirm whether the plan provides the required recovery point. |
| Upstash | 5 | Use a bounded plan or usage alert. Monitor commands per flow and dormant resources. |
| Resend | 0 | Use an eligible free tier for low-volume warnings. Confirm delivery quota before enabling magic links. |
| Domain, GitHub plan or usage headroom | 10 | Include monthly equivalent of annual renewal and any plan upgrade, then rebalance before purchasing. |
| **Total limit** | **50** | Alert at 35 and 45. Check forecast weekly and give the owner a choice before adding spend. |

Provider caps may interrupt service. Keep operator alerts and emergency
budget authority in the account inventory. Review drift on the first working
day each month. Approve any increase before changing plans.
[Vercel pricing](https://vercel.com/pricing) · [Turso pricing](https://turso.tech/pricing) · [Upstash pricing](https://upstash.com/pricing/redis) · [Resend pricing](https://resend.com/pricing)

## Proposed service objectives

Measure before committing publicly. Start with 99.5% monthly availability for
the login entry point, app-side test initiation p95 under 1 s warm, and app-side
callback p95 under 2 s warm with a controlled provider. Measure cold starts,
provider wait and browser interaction separately. Target mobile p75 LCP at
2.5 s or less, INP at 200 ms or less, and CLS at 0.1 or less. Report sample size,
region, device class, and test profile. Investigate missing telemetry before
interpreting a quiet dashboard.

Start with a 24-hour recovery point and four-hour recovery time. Confirm backup
frequency, key recovery and timed restore on the actual plan. Track SSO
verification counts by protocol and outcome, app/provider/DB latency,
credential and certificate expiry, cron last-success time, rate-limit
degradation, and estimated monthly spend. Keep alert payloads free of identity
claims. Baseline before adding caching or infrastructure. Profile repeated
session reads, callback writes, and cleanup query plans first.
