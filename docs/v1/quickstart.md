# Test Entra SSO

Use a test Entra application and identities created for the experiment. Start
by signing in with GitHub and opening the toolkit workspace. To inspect a JWT
or SAML sample without running federation, use the decoder on the home page.
A decoded sample shows structure. A verified test records which trust and
policy checks passed.

These steps follow the staging baseline. The V1 roadmap proposes a unified
wizard and group-to-persona sandbox. Where a capability is proposed, the guide
describes how to inspect the existing evidence today.

## SAML

1. In **SAML Setup**, copy **Entity ID (Identifier)** and **Reply URL (ACS URL)**.
   In Entra open the test enterprise application and choose **Single sign-on
   → SAML**. Paste both values under **Basic SAML Configuration**. Use the
   exact environment URLs shown by the toolkit.
2. Assign the test account to the enterprise app. In Entra copy the app's
   Federation Metadata URL or download the XML. Import it in the toolkit.
   Align Entra's signing options with the toolkit's response/assertion
   requirements. If Entra verifies signed AuthnRequests, configure the
   workspace's public signing certificate from SP metadata in the enterprise
   app, then enable **Sign authentication requests** in the toolkit.
   Check the existing setting during an upgrade. Older releases sent unsigned
   requests even when the stored setting was enabled. Use unsigned requests
   for an existing unsigned setup if the provider permits them.
3. Keep one signed baseline. Save, run the preflight under **SSO Laboratory**,
   and start a SAML test. Sign in as the assigned test user. Check the
   verified assertion, issuer, audience, valid time, observed attributes,
   request correlation and test verdict.
4. To test encryption, download the workspace encryption certificate in
   **Settings**, import it in the Entra enterprise app under **Token
   encryption**, activate it, and enable encrypted assertions in the
   toolkit. Use the same app/workspace pair. Run the same test again.
   Verify that the app can decrypt and validate the encrypted assertion.
   Certificate mismatch or tenant feature restrictions can block this step.
5. Review the result and **Test History**. If it fails, copy the correlation
   ID and compare the metadata, signing requirements and ACS with the
   provider settings. Look up the matching Entra sign-in entry. Restore the
   baseline settings after testing.

## OIDC

1. In the toolkit's **OIDC Setup**, copy the callback. In Entra create a
   test app registration for the appropriate tenant and register a **Web**
   redirect URI under **Authentication**. Paste the exact callback.
2. Copy the application/client ID, tenant ID and applicable issuer. Create
   a client secret in **Certificates & secrets** and copy its value into
   the toolkit. Enter the exact discovery issuer or select the correct
   Entra cloud and tenant ID. Use authorization code and
   `openid profile email`. Save and preflight.
3. Assign or grant consent to the test account as required by tenant policy.
   Run the OIDC test. Review the verified ID token claim source separately
   from UserInfo, including issuer, audience, subject, roles and groups.
4. If Entra denies the attempt, check the test assignment, tenant, consent,
   and exact registered Web callback. If the app reports an issuer mismatch,
   compare the saved string with the discovery document, including a
   trailing slash where the provider publishes one.
5. Repeat with a second test user and compare the two results. Sign out
   between tests or use separate browser profiles for different identities.

## Compare permissions

1. In the test tenant create two accounts or assignments that differ by
   test group or app role. Configure Entra to emit roles or stable group IDs
   for the application. Keep both accounts assigned to the enterprise app
   when testing claim differences.
2. Run the same protocol with each account. In the lab compare **roles**,
   **groups**, protocol metadata and rule outcomes. For OIDC identify the
   claim source. For SAML check the exact attribute name. If group overage
   appears, record membership as unknown for this response.
3. Use a claim rule to check whether an expected value is present. Keep
   administrative grants separate. If you test existing member role
   assignment in staging, use the controlled owner/member scenarios in
   the staging guide and verify recovery from a separate owner session.
4. When the V1 sandbox role feature ships, select a test-only group or
   app-role mapping and rerun both identities. Verify that the sandbox
   view and rationale change without granting management access.

On a phone, open the configured workspace test link, run the available protocol,
and use the result and history views. Use a desktop for Entra app setup and for
reviewing large payloads. When asking for support, share only the correlation
ID, app and cloud, time, and sanitized error category.
[Detailed Entra setup](../entra-setup.md) · [Human verification scenarios](../HUMAN-TESTING.md)
