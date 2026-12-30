# Human testing guide

Use this checklist on staging before promoting the laboratory changes to production.
Record the deployment commit, workspace, provider, browser, test time, correlation
ID, expected result, actual result, and verdict for each scenario. Omit secrets,
session cookies, raw reusable tokens, and private keys from shared evidence.

The toolkit's staging and production SAML flows were reported successful on
November 25, 2026. Repeat the affected staging cases after this release. Live
OIDC, GCC High, Okta, email delivery, and tenant policy outcomes require validation.

## Preparation

- [ ] Confirm **Build and SSO checks** passed for the staging candidate and record the approved full SHA. The owner deploys that commit using the [operator runbook](v1/operations.md#deployment-and-rollback). Confirm the staging URL and deployed SHA in Vercel before testing.
- [ ] Apply database migrations through **0008_diagnostic_retention** to staging using its established migration workflow. For a database managed by schema push or manually applied migrations, review its current schema and migration history before applying changes. Run the read-only readiness check from the deployment runbook.
- [ ] Confirm `AUTH_URL` or `NEXTAUTH_URL` matches the stable staging URL and all existing encryption keys are retained.
- [ ] Prepare an original GitHub owner, an ordinary member, a delegated admin, an assigned SSO owner, and a separate workspace. Keep an independent owner recovery session available while editing policy.
- [ ] Prepare commercial Entra SAML and OIDC apps assigned to the test users. Configure the exact staging URLs. Add GCC High and Okta test tenants for their provider-specific cases.
- [ ] Open **SSO Laboratory** from the sidebar. Save the current working setup as a named profile for each configured protocol.

Test records and settings snapshots are workspace-scoped. Detailed test evidence
is visible for 30 minutes, or up to 24 hours from test initiation if saved by an
owner. Redacted summaries remain for seven days. Save sanitized observations promptly.
Profile activation replaces the current setup for that protocol and requires a
fresh member sign-in. Capture a profile before making an experimental change.

## Login and recovery

### H01 — Find and sign in to a workspace

- [ ] Open `/login` in a fresh browser session. Enter a full workspace link, then repeat with its ID and verified domain.
- [ ] Confirm the correct workspace appears and only enabled SAML/OIDC providers are offered. Complete each configured provider's sign-in.
- [ ] Enter an unknown workspace and confirm the page explains that sign-in is unavailable and offers a way back.

Expected result — allowed members see their own verified claims. Workspace lookup
alone grants no access. Original owner recovery works through GitHub.

### H02 — Delegated Owner and Admin authorization

- [ ] As the original owner, grant Admin to a member, then sign in as that member with the configured IdP role. Confirm dashboard access and read-only provider settings.
- [ ] Grant Owner to the member, start a fresh elevated SSO sign-in, and verify provider settings, claim rules, workspace access, and certificate controls are available.
- [ ] Remove the local assignment from an independent owner session and revisit a settings URL in the affected session.
- [ ] Repeat with an assigned member who lacks the configured IdP role. Verify that a role in another workspace grants no access here.

Expected result — role changes end the affected member's workspace sessions.
Both the local assignment and the verified elevated role are required. The
original account retains recovery access.

### H03 — Passwordless email

- [ ] Configure `ENABLE_EMAIL_SIGN_IN=true`, `RESEND_API_KEY`, and a verified `RESEND_FROM_EMAIL` in staging and redeploy. Confirm the email form is visible.
- [ ] Request a link for a new test address, check delivery, redeem it, and confirm a personal workspace is created. Attempt to redeem the same link again.
- [ ] Request another link and try it after its 15-minute lifetime. Request sign-in for an existing GitHub-linked address and confirm that account still requires its GitHub recovery path.

Expected result — links are single-use and expire. Personal email sign-in grants
access to that identity's personal workspace. Workspace membership still follows
the selected workspace's SSO policy.

## Provider compatibility

### H04 — Commercial Entra OIDC

- [ ] Copy the toolkit callback into the Entra app's **Web** redirect URIs. Save its tenant-specific issuer, client ID, secret value, `code` response type, and `openid profile email` scopes.
- [ ] Reload the setup page, run preflight, and complete a diagnostic sign-in from the laboratory. Repeat as an ordinary member through the workspace link.
- [ ] Check the result's issuer, audience, rule outcomes, authentication evidence, and immutable configuration snapshot.

Expected result — valid signatures, nonce, state, and PKCE complete successfully.
The result is associated with this workspace and cloud.

### H05 — GCC High OIDC and SAML

- [ ] Confirm `/oidc` opens the same editor as `/oidc/setup`. Choose **US Government / GCC High** and enter the tenant ID. Also test a full `https://login.microsoftonline.us/{tenant-id}/v2.0` issuer URL.
- [ ] Save, reload, and confirm authorization/token endpoints remain on the `.us` tenant authority. Run preflight and complete diagnostic and member OIDC sign-ins using the government app registration.
- [ ] Verify signing-key retrieval and issuer matching. Complete the same tenant's SAML sign-in using its metadata and the displayed toolkit endpoints.
- [ ] Restore the commercial profile and repeat a commercial sign-in.

Expected result — the reported `.us` rejection is resolved and no government
configuration silently changes to a commercial endpoint. Record the results
against [community discussion #5](https://github.com/gabecorsini/atomicentra-sso-toolkit).

### H06 — Okta OIDC

- [ ] Create an Okta OIDC Web Application with code flow and the displayed callback, assign the test user, and enter its exact discovery issuer, client ID, and secret.
- [ ] Complete a diagnostic test and a member sign-in. For elevation, emit the configured `roles` value in the ID token and assign the local role.
- [ ] Test a user denied application assignment, then test an incorrect client ID or expired secret in an experimental setup.

Expected result — passing and expected-denial runs appear with useful evidence.
Record the Okta authorization server type and claim configuration. Consult the
[setup walkthrough](entra-setup.md) for issuer differences.

### H07 — Okta SAML

- [ ] Set Okta's Single sign-on URL and Audience URI to the toolkit ACS and entity ID. Import IdP metadata and align response/assertion signing.
- [ ] For member sign-in, use a persistent NameID based on a stable identifier. Complete a passing diagnostic test and member sign-in.
- [ ] Test an unassigned user, then a missing required role or claim. Restore the working setup.

Expected result — allowed sign-ins have a stable workspace-scoped identity.
Expected denials and failed claim checks are explained without granting access.

## Profiles, request controls, and preflight

### H08 — Profile capture, activation, and historical settings

- [ ] Save a working configuration as **Baseline A**. Change a setting and capture **Experiment B**. Verify both versions appear for the chosen protocol.
- [ ] Activate A, run a test, activate B, and run another test. Confirm member sign-in uses the currently active setup for that protocol.
- [ ] Inspect the first run after editing the active setup again.

Expected result — the first run retains its original settings and rule snapshot.
Profile names and IDs distinguish saved versions. Saving or reading profiles
exposes no client secret. Another workspace's profiles remain inaccessible.

### H09 — Preflight and exact URLs

- [ ] Run preflight for a working provider and compare the displayed callback, ACS, and entity ID to the provider configuration.
- [ ] Use an experimental provider setup with a discovery issuer mismatch, an invalid metadata URL, or an expired IdP signing certificate.
- [ ] Confirm checks include their observation time. Test a disabled protocol as well.

Expected result — actionable failures identify the relevant provider area.
Certificate fingerprints and validity dates are visible. Preflight success is
followed by a real sign-in to validate credentials and provider policy.

### H10 — OIDC request options

- [ ] Save `prompt=login`, preview the saved request, and run a test. Repeat with `select_account` and `consent` where the provider supports them.
- [ ] Test `prompt=none` in a session that requires user interaction. Expect either a silent success or a recorded provider denial according to that provider session.
- [ ] Set maximum authentication age to `0`, then inspect returned `auth_time`. Test login hint, domain hint, authentication context, and a supported ID-token claims request.
- [ ] Clear the options, save, and confirm the next request uses defaults.

Expected result — saved options reach the authorization request, and unsupported
provider options produce a useful result. State, nonce, and PKCE remain generated
by the toolkit. Record provider-specific behavior for every option tested.

### H11 — SAML request options

- [ ] Choose a supported NameID format, enable ForceAuthn, preview the saved XML, and run a test.
- [ ] Turn off ForceAuthn, enable IsPassive, and test with and without an existing IdP session.
- [ ] Request an authentication context and comparison mode supported by the tenant. Inspect the context returned in verified evidence.
- [ ] Attempt to enable both ForceAuthn and IsPassive. Restore the working options afterward.
- [ ] Before promoting, use a representative upgraded workspace to verify unsigned requests where the IdP permits them. Then upload the public SP signing certificate, enable **Sign authentication requests**, and verify signed requests. Exercise an encrypted assertion with the IdP's separate token-encryption setting.
- [ ] Where IdP metadata requires signed requests, confirm preflight explains how to fix an unsigned setup. Check that refreshing setup and saving an unrelated field preserves the selected request-signing setting.

Expected result — XML reflects saved options and the provider returns an
appropriate success or status. Conflicting options are rejected by the toolkit.
Starting the test applies the configured request signing.

## Diagnosis and comparison

### Browser and phone layout

- [ ] On desktop and a phone, open the landing page, switch between **OIDC / JWT** and **SAML Assertion**, and decode a synthetic sample in each mode. Check that long values wrap and invalid input has a visible error.
- [ ] At phone width, use the navigation drawer, run a saved test, and inspect and copy claims. On desktop, repeat with the keyboard and check that focus stays visible.

### H12 — Rejected response and browser state

- [ ] Start a test, then let its ten-minute state expire before completing the callback. Repeat in a different browser session or after removing the state cookie.
- [ ] In an experimental provider app, use an incorrect audience or signing configuration, then restore it and repeat a valid test.
- [ ] Open the laboratory history and inspect the failed run or its correlation ID. Check that failed payloads do not become workspace sessions or verified claims.

Expected result — state, signature, audience/destination, time-bound, issuer,
and credential categories have guidance where those errors are observed.
Initiation failures and rejected member flows are recorded for workspace admins.

### H13 — Compare runs

- [ ] Select a before/after pair where a claim or role changed and load the evidence.
- [ ] Verify added, removed, and changed claims, rule outcomes, configuration changes, SAML metadata, and authentication/access changes.
- [ ] Toggle filtering of volatile claims. Inspect an older legacy record as well.

Expected result — the comparison identifies meaningful changes, the full evidence
remains available, and missing historical evidence is described accurately.

### H14 — Claim enforcement and audit mode

- [ ] Configure a required claim rule that passes, run a member sign-in, and record the result.
- [ ] Change the expected value so it fails. In enforce mode confirm access is blocked. In audit mode confirm the member sees the failed rule and warning.
- [ ] Attempt elevated access during a failed required-claim run.

Expected result — failed required checks prevent elevation. Historical runs
retain their original rule outcomes and configuration evidence.

### H15 — PIM lifecycle

- [ ] With local Admin or Owner assigned, sign in before PIM activation and record the roles and access decision.
- [ ] Activate the app-role-bearing eligible group, allow the tenant's documented propagation interval, and start a fresh sign-in. Record the new roles and access decision.
- [ ] Deactivate the group and start a fresh sign-in again. Separately revoke the local assignment and check that an existing session ends.

Expected result — fresh claims and the local assignment explain access. Record
existing elevated-session expiry separately from fresh sign-in behavior.

### H16 — Groups, MFA, and Conditional Access

- [ ] Compare ordinary and MFA-required sign-ins and inspect `amr`, `acr/acrs`, `auth_time`, or SAML AuthnContext when returned. For SAML, `acr/acrs` is not applicable; use AuthnContextClassRef, Assertion IssueInstant, and Conditions or SubjectConfirmation expiry.
- [ ] Locate matching Entra sign-in logs by user, application, time, and any recorded provider correlation ID. Inspect Authentication Details and Conditional Access.
- [ ] If a group-overage test user is available, confirm the toolkit identifies the indicator and explains that the full list needs a separate provider lookup.

Expected result — the toolkit distinguishes returned evidence from the policy
result in Entra logs. Absence of an authentication claim is recorded as unknown.

### Access simulation with two test users

- [ ] Run two verified diagnostic sign-ins with different role or group assignments. Load both runs in **SSO Laboratory** before their detail windows expire.
- [ ] In **Access simulation**, map the verified app-role value to **Editor** and the exact group object ID to **Viewer**. Confirm which preview exposes an editable sample field and check the matching reason.
- [ ] Add a matching **Denied** rule, then test an unavailable group claim or overage indicator. Verify the preview explains denial or uncertainty. Repeat for the other protocol as test accounts permit.
- [ ] Check an ordinary member sign-in separately and confirm the preview changes did not alter workspace policy, membership, or the active profile.

### H17 — Data isolation and secret handling

- [ ] As an ordinary member, attempt to open `/lab` and the laboratory APIs. As a delegated admin, verify read access and rejection of profile/options writes.
- [ ] Using a separate workspace, try known profile and attempt IDs from the first workspace. Expect inaccessible records and no cross-workspace mutation.
- [ ] Inspect snapshots, previews, browser network responses, and failures after an incorrect secret test. Confirm reusable tokens, private keys, and client secrets are absent.

Expected result — owner-only mutations and workspace-scoped reads are enforced
on the server. Diagnostic claims are available only through authorized views.

## CAE feasibility review

### H18 — Choose a supported resource before live implementation

- [ ] Read the [CAE feasibility report](cae-feasibility.md) with the tenant administrator. Select the target cloud, resource operation, scopes, and dedicated test account.
- [ ] For commercial Entra, verify the selected API's CAE behavior. For GCC High, confirm a supported Exchange Online operation and government resource audience.
- [ ] Record the permissions and approved test event for a future resource-client implementation.

Expected result — a supported target or a specific blocker is documented. The
current toolkit provides the investigation and prerequisites. A future CAE client
must handle trusted claims challenges, request replacement tokens, and bound
retries before advertising `cp1`. Live CAE revocation testing follows that work.

### Member SAML evidence

- [ ] Run a routine SAML member sign-in and a separate verified diagnostic test with synthetic claims. Confirm the member run has status and claims and the diagnostic run offers raw XML in the inspector.
- [ ] As an owner, save one diagnostic result and leave another unsaved. Reload after 30 minutes and check that only the saved result retains its details. After 24 hours, both results should show summaries. Delete one result and verify it is gone from history. Check that a workspace Admin cannot save or delete evidence.
- [ ] After the next scheduled cleanup, confirm from counts that raw SAML responses and detailed claims are absent on member and expired attempts.

## Repository settings and promotion

### H19 — Discussion notifications

- [ ] In the community repository select **Watch → Custom → Discussions** and save.
- [ ] Verify delivery for the next new discussion and a reply using your preferred GitHub notification settings.

Expected result — discussion and reply notifications arrive for the selected
account. The integration cannot change this account's custom watch setting here.

### H20 — Required checks and database readiness

- [ ] In private repository settings, check whether the GitHub plan permits branch protection/rulesets and require **Build and SSO checks** for staging and main when available.
- [ ] Confirm migrations through 0008 are applied to the destination database before serving the new routes. Keep staging's schema and migration evidence with the release checklist.
- [ ] On the stable staging origin, save a test configuration and confirm that a preview hostname with a different configured canonical origin cannot change it. Verify that diagnostic responses have private, no-store cache policy and no-referrer and framing restrictions through the hosted edge.
- [ ] Run the live sign-in checks, then promote staging to main through a PR with green CI. Verify the production deployment and smoke-test owner recovery and affected protocol flows.

Expected result — current-commit verification and live staging evidence accompany
the promotion. Any unavailable GitHub plan capability is recorded as a blocker.

### H21 — Release drafts

- [ ] After verifying the production deployment SHA, run **Prepare release drafts** with the version, that full SHA, and reviewed public notes.
- [ ] Confirm the private and community drafts target the intended commits and contain the intended notes. Review and publish according to the release decision.

Expected result — both drafts exist. The community token remains scoped to the
community repository. This workflow was already verified on a private
pre-release. Public versioning starts at 1.0.0.

## Record results

Copy this row for each scenario and each provider combination tested.

| Scenario | Deployment commit | Workspace / provider / cloud | Browser | Time | Correlation ID | Expected | Observed | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| H01 | | | | | | | | |

Restore the saved working profiles after experiments. Record remaining failures
in [TODO.md](TODO.md) with sanitized evidence and reproduction steps.

## Architecture review follow-up smoke checks

- [ ] For H04–H06, check the issuer exactly against discovery and confirm a valid
  code-flow login succeeds. Cancel at the provider and confirm the denial
  appears in history without creating a session.
- [ ] For H13, compare two OIDC runs with source information, including
  conflicting ID token and UserInfo display values when available. Verify rule
  input labels, then inspect an older record with unknown sources.
- [ ] For H02, verify both a new GitHub owner and a returning GitHub owner after
  the account-linking change. Review the count-only legacy cleanup separately.
- [ ] Review the restore rehearsal and key custody with the database and secrets
  operators before making any wrapping key changes.

See the [operator guide](architecture-review/11-operational-remediation.md).
