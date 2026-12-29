# Operator runbook

Use this page with the deployment owner account. Save project links, target IDs
and secret references in a private operator record. Use a password manager for
recovery values and MFA recovery material. Keep a second verified recovery
method for each vendor account.

## Locate each control

| Control | Where to look | What to record |
| --- | --- | --- |
| Git and releases | Private GitHub repo, **Pull requests**, **Actions**, **Settings** and **Releases** | Branch rules, owner/automation permissions, last verified SHA, release draft IDs |
| Vercel | Project **Settings → Git**, **Domains**, **Environment Variables**, **Deployments**, **Logs**, **Usage**, and **Cron Jobs** | Project/team, branch mapping, stable staging and production URLs, region, enabled cron and spend limits |
| Turso | Organization dashboard, database and backups for each environment | DB name, region, connection secret reference, retention, last restore and owner |
| Upstash | Redis database overview, usage and credentials | Endpoint reference, namespace or instance, command quota and last alert |
| Resend | Domains, API Keys, and Logs | Verified sender, key reference, rejected submissions, domain status and quota |
| Entra | App registrations, Enterprise applications, and Sign-in logs | Tenant/cloud, application IDs, redirect URLs, assignments, key/cert expiration, test identities |
| DNS/registrar | Zone and registrar dashboard | Zone owner, renewal, TTL, verified Vercel records, Resend records, and workspace verification records |

[GitHub repository](https://github.com/gabecorsini/atomicentra-sso-toolkit) · [Vercel project](https://vercel.com/gabe-corsinis-projects/atomic-entra-saml-oidc-testkit)

## Deployment and rollback

1. Identify the staging candidate SHA. Confirm the PR's CI, dependency audit,
   tests and migration impact. Review the staging environment's canonical URL
   and credential scopes. Owner approval and the tested SHA go in the release
   record. See the [release gates](engineering.md).
2. For schema changes, verify the destination database with read-only schema
   and migration history inspection. Check through 0008 for this baseline.
   Compare old data and schema to the tested upgrade. Create and verify a
   recoverable backup with its matching keys.
3. Apply approved migrations from the selected revision to the named
   environment using the established database workflow. For databases already
   managed by checked-in Drizzle migrations the command is
   `npm run db:migrate` with that environment's `TURSO_DATABASE_URL` and
   `TURSO_AUTH_TOKEN`. Confirm the target before invoking it. A legacy
   schema-push database needs reconciliation before running the migration chain.
4. From the approved revision, with the destination environment's credentials
   loaded, run `npm run deploy:check -- https://<canonical-host> <database-host>`.
   Use the independently recorded canonical origin and exact Turso hostname.
   The check reads schema metadata and migration history and checks local
   credential configuration. It does not apply migrations, test key recovery,
   or make a deployment. Reconcile any schema-push history with the operator
   before attempting to migrate or release it.
5. In Vercel open **Deployments → Create Deployment** and enter the approved
   full Git SHA. Choose the intended release branch if Vercel asks which
   branch configuration to use. Confirm the Git SHA, environment, canonical
   domain, successful function start, and absence of database schema errors.
   Run owner login and the staged SAML/OIDC smoke cases with test accounts.
   [Vercel deployment from a Git reference](https://vercel.com/docs/git#creating-a-deployment-from-a-git-reference)
6. For production, repeat authorization, backup, migration and SHA checks
   for the accountable production target. Watch 5xx, callback outcomes, cron
   and rate-limit alerts. After verification, dispatch **Prepare release drafts**
   on main with the verified full SHA, version and public notes. Review both
   drafts before publication. [Staging acceptance](../HUMAN-TESTING.md)
7. If critical behavior fails, capture the deployment SHA and sanitized request
   IDs. In Vercel select the last verified, schema-compatible deployment and
   use the approved rollback or promote action for that environment. Verify
   Git state, live alias and rollback smoke. Database changes require their
   own recovery decision. Freeze writes before any restore that would drop
   subsequent data. Reconcile the affected records and report the recovery
   point before reopening traffic.

Record commit, environment, expected/actual results, timestamp, approver,
backup reference, fallback deployment SHA, and active incidents. If an auto
deploy occurs before approval, pause promotion and correct its trigger in the
provider settings.

## Reconcile an empty migration journal

Use this procedure when the running database has the V1 schema through
`0008_diagnostic_retention` and its Drizzle journal is empty. Confirm the Turso
hostname against the active Vercel deployment and take a recoverable backup.
From the checkout containing these scripts, load the destination's
`TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in your shell. Run the read-only check
with the hostname you verified independently.

```bash
npm run db:reconcile-journal -- 'your-production-database.turso.io'
```

The tool builds a fresh reference from the checked-in migrations and compares
tables, columns, defaults, foreign keys, and indexes. It allows additional
non-unique indexes. A mismatch or conflicting journal stops the operation.
When the dry run reports a match, record the baseline with the same hostname.

```bash
npm run db:reconcile-journal -- 'your-production-database.turso.io' --apply
```

The apply step writes the checked-in hashes and timestamps to the migration
journal in one transaction. With the full production environment loaded, run
`npm run deploy:check -- https://ssotoolkit.atomicentra.com <verified-turso-host>`.
Save the backup reference and command result in the release record, and reload
the production dashboard.

## Config and credentials

| Variable or credential | Use and handling |
| --- | --- |
| `AUTH_URL` / `NEXTAUTH_URL` | Stable HTTPS origin per environment. `AUTH_URL` takes precedence for toolkit URLs and browser requests that change settings or evidence. Register exact HTTPS callbacks at GitHub and Entra and run authenticated tests on the configured origin. |
| `AUTH_SECRET` / `NEXTAUTH_SECRET` | Auth.js and signed OIDC state. Use separate secure random values per environment. Coordinated replacement can invalidate in-flight sign-ins. |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | Owner OAuth app for the intended origin. Start with a recovery session, rotate at GitHub, update Vercel, retest original owner, then retire the old credential. |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Confirm the database target and region. Replace the access token in Turso and Vercel, verify DB availability, then revoke the old token. |
| `OIDC_SECRET_KEY`, `SP_PRIVATE_KEY_ENC_KEY` | Distinct wrapping keys. Restore matching keys with the database. Treat replacement as a data migration. Keep recovery copies separate from backups. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Distributed limiter. Test connectivity and check degradation after replacement. Verify trusted client headers at the Vercel edge. |
| `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `ENABLE_EMAIL_SIGN_IN` | Warnings and optional magic links. Verify the sender domain and test submission separately from delivery. V1 owner access uses GitHub. |
| `CRON_SECRET` | Current daily cleanup route requires a matching Bearer credential. Review Vercel cron logs before trusting retention. Compare staging and production schedules and impact. |
| `COMMUNITY_RELEASE_TOKEN` | Private repo Actions secret. Grant only community-repo Contents write and set an expiration. Verify release draft generation after rotation. |

After deployment, confirm the next scheduled cleanup completed. It clears
previously stored raw responses and detailed claims on member runs and expired
diagnostic runs. The application enforces a 30-minute detail window for tests,
up to 24 hours from initiation when an owner saves the details, and seven days
for the redacted summary. Historical details become subject to those limits
when the release is deployed. Verify with counts and synthetic sign-ins.
Review backup retention separately because older backups may contain payloads.

When changing a domain, lower its TTL ahead of the cutover where practical,
verify ownership in Vercel, and copy the exact DNS values Vercel supplies.
Confirm TLS plus the canonical origin and update the GitHub callback, Entra
redirect URI, SAML Entity ID/ACS and support links in the same change. Keep the
old records until the switch and rollback window are verified. Workspace
discovery uses a separate TXT verification from the app's domain routing.
For Resend, use the domain records shown in Resend and wait for verification
before enabling outbound mail.
[Repo environment example](../../.env.example) · [Origin helper](../../lib/toolkit-origin.ts)

## Backup and restore drill

1. Confirm the target database, latest successful backup, retention and
   available point-in-time restore or export capability in Turso. Record
   when it was captured and the key IDs or custody references needed.
2. Restore into a **new isolated database**, using the provider's applicable
   restore or export/import procedure. Give it separate test credentials and
   disable delivery jobs. Preserve the original snapshot.
3. Point an isolated runtime at the restore, load matching wrapping keys from
   their independent location, confirm schema/migration history, count rows and
   verify owner links, test configuration and saved profiles. With approved
   test data, exercise decrypted OIDC client configuration and a SAML signing
   key. Keep reports to counts, timestamps and synthetic results.
4. Record actual recovery point and elapsed recovery time. If a required key
   is missing or data fails authentication, stop and find the matching recovery
   version. Evaluate backup age and missing writes before any live switch.
5. Revoke temporary access and retire the isolated copy according to the backup
   policy. Record the next rehearsal date and operator. Repeat quarterly and
   before changing the wrapping format.

Treat SP certificate replacement as a federation configuration change.
Coordinate IdP trust, metadata, encrypted assertion compatibility and a known
working rollback before rotating the certificate. Use the issue #21 contract
for database wrapping keys. [Recovery contract and legacy account cleanup](../architecture-review/11-operational-remediation.md)

## Troubleshooting

| Symptom | Check first | Recovery cue |
| --- | --- | --- |
| Wrong issuer or redirect | Current Vercel SHA and canonical URL, exact provider issuer, tenant cloud, redirect audience and scheme | Copy fresh URLs from setup and restart a test. Verify government and commercial registrations are separate. |
| SAML signature or decryption failure | Provider metadata, signing cert fingerprint and expiry, request versus assertion options, SP encryption key/metadata | Fix provider trust or restore the compatible certificate pair. Use a dedicated test application. |
| OIDC denied or state expired | Sanitized failure category, Entra log for the same user/time, canonical host, browser and requested prompt | Start a fresh test in the same browser. Review sign-in logs for policy and assignment details. |
| Roles/groups missing | Verified source, exact role/group IDs, assignment, overage flag, local policy revision | Run a new session after assignment propagation. Keep diagnostic persona and management roles separate. |
| Login loop or 5xx after deploy | Vercel logs, migration state, Turso region/token, latest workflow and origin/env scope | Compare known-good commit, backup and schema. Use owner recovery in a separate browser and roll back only to a compatible deployment. |
| Rate limit degraded or frequent 429 | Upstash quota, edge IP header, sandbox traffic, recent deployments | Restore Redis access and check configured ingress. Record per-instance fallback in the incident. |
| Warning or purge missing | Cron last-success, `CRON_SECRET` scope, Resend acceptance and log timestamps | Correct missing configuration and verify the next scheduled job. Running the job manually can delete expired records and send mail. |
| Cost forecast near ceiling | Billing usage by vendor, preview count, database rows, Redis commands, cron work | Disable unused previews or optional services after review. Keep identity retention and workspace limits bounded. |

Support evidence includes the affected hostname, time, protocol, deployed SHA,
correlation ID and sanitized failure category. Keep raw tokens, assertions,
account secrets and claims out of tickets and shared notes.
