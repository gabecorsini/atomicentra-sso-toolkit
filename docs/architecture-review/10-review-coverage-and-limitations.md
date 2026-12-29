# Review coverage and limitations

Reviewed 2026-12-02 UTC. Default-branch SHA and local checkout matched. Branch comparison used GitHub commits and trees.

| Ref examined | Tip | Extent |
|---|---|---|
| main | 3216a1ad536fb27974a30f3afa6a02eb45c7b36f | Authoritative architecture, source and tests |
| staging | de972986bc0128b990aadf06b9798802e58ccfa1 | 12 ahead / 3 behind main by ancestry; lab APIs, backlog, auth and selected findings cross-checked |
| feature/sso-test-laboratory | 95199d831a821bb2ccdfb84f70a1352f2012e2ef | Compared change set, 11 ahead / 3 behind |
| feature/workspace-access-and-signin | bf0f4eaf62055d1698e46e64cca61175dbf4b235 | Compared change set, 3 ahead / 3 behind |
| planning/sso-feature-backlog | 9a0eec77133c3ded4c4cf90f2c96ed685a24ce56 | Compared change set, 8 ahead / 3 behind |

PR inventory #1–14 and open/closed issue search reviewed before creating tasks. No standalone pre-review issues returned. Main includes staged trust and verification changes through #11, including #3 hardening, #8 feedback and #10 migration/SSO CI. #12–14 merged into staging. Staging's TODO tracks accepted features, migrations, human acceptance and CAE feasibility. A merge commit count is not a missing-fix count. Reconcile trees before promotion.

**Source coverage.** Reviewed tracked-path inventory, README, historical QA passes 3/4, mission workflow, validation guidance, auth and proxy, workspace setup/policy, SAML and OIDC initiation/callbacks, dependencies implementing callback checks, signed reference extraction, metadata and URL safety, state and cookies, owner/member identity, config and rules, inspector and history, schema/migrations, key and mail handling, limiter, cleanup and CI/release manifests. Examined selected dependency internals from the installed checkout. UI and auxiliary scripts were sampled. No claim of exhaustive dependency audit or line-by-line review of staging.

**Executed.** On the main SHA, Node 24.22.1, `npm run lint` completed cleanly. Initial `npm test` reached migration application then failed parsing TypeScript --showConfig output. A separate run of the signed workspace suite initially hit sandbox EPERM binding its loopback mock IdP. With network permission, that suite passed on a newly migrated disposable database, and the full unmodified `npm test` rerun exited 0, including drift check, migrations, production build, traced validator and signed SSO cases. These results validate existing test assertions only. No fresh npm audit, independent penetration test, live SSO, or external service delivery test was performed.

**Open validation.** Record staged H-series acceptance (including migrations 0006/0007, owner recovery, role changes and GCC High), actual edge header rewriting and response headers, branch-rule enforcement, DB FK enforcement/backups and restore with matching master keys, hosted cron execution and email acceptance. Verify actual traffic volumes, cost, alerts, assistive technology and backup retention with the operator. No access to production settings or personal records was needed. No production deployment or data change was performed. No conclusion about past credential disclosure, successful exploitation or current service availability is implied.
