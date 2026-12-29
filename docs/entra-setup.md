# Configure and test Entra sign-in

Use the setup page in the environment you are testing. Staging and production
have different callback origins and can have different workspace IDs.

## OpenID Connect

1. In Entra **App registrations**, register a single-tenant application. Under **Authentication → Add a platform → Web**, paste the full redirect URI from **OIDC Setup**.
2. Copy the Directory (tenant) ID and Application (client) ID. Under **Certificates & secrets**, create a client secret and copy its value. Enter these values in **OIDC Setup**, select authorization code flow (`code`), include `openid`, and enable the configuration.
3. In **App roles**, create the elevated role with the exact value configured in workspace access. Under the enterprise application's **Users and groups**, assign the user or group. The toolkit reads the signed ID token's `sub` and `roles` claims.
4. Enable member sign-in in workspace settings. Open **Sign in with SSO** in a separate browser session, enter the workspace link, and choose **OpenID Connect**. Verify the ordinary member's claims first, then test the assigned administrator or owner with a fresh session.
5. For AADSTS50011, compare the full Web redirect URI including host, path, and workspace ID. For an invalid client error, check the secret value and expiry. If elevation is missing, compare the signed role value with the workspace configuration and local assignment.

## SAML

1. In **Enterprise applications → Single sign-on → SAML**, copy the workspace's Entity ID and ACS Reply URL from **SAML Setup**. Use the workspace member sign-in URL for the Sign on URL.
2. In **SAML Certificates**, select **Sign SAML response and assertion** with SHA-256 and align the toolkit's signing requirements. Import the App Federation Metadata URL or its XML in the toolkit.
3. In **Attributes & Claims**, include the Entra object identifier or a persistent NameID. For elevated access, emit the assigned app role in the role claim and match its exact value in workspace settings.
4. Start the test from the workspace sign-in page. For state or request mismatch errors, start a fresh sign-in in the same browser and deployment. For signature failures, check the active signing certificate against the imported metadata.

## GCC High / US Government

In OIDC Setup choose **US Government / GCC High** when entering a tenant ID, or
enter the full issuer `https://login.microsoftonline.us/{tenant-id}/v2.0`.
Copy the redirect URI from the same deployment where the test will run. Use the
app ID and secret from that government tenant. Save, reload, and run laboratory
preflight before signing in. The authorization and token endpoints must remain
on the selected tenant's `.us` authority. Check issuer and JWKS validation with
that tenant and repeat the SAML regression test using its federation metadata.

## Okta

For OIDC, create an Okta OIDC Web Application with authorization code flow and
register the callback displayed by this toolkit. Enter the exact issuer from
Okta's discovery document, such as `https://{your-org}/oauth2/default` for a custom
authorization server. An organization authorization server has a different issuer.
Use the client ID and secret from the same app and assign the test user.
The toolkit discovers the endpoints for a full generic issuer URL.

For member sign-in, include any elevated `roles` claim in the ID token and match
its exact value to the workspace's configured admin role. Custom authorization
server availability and claim options depend on your Okta subscription.

For SAML, configure the displayed ACS as the Single sign-on URL and entity ID as
the Audience URI. Import the Okta IdP metadata. For stable member identity, use
a persistent NameID backed by an immutable identifier. Configure the role attribute
as `http://schemas.microsoft.com/ws/2008/06/identity/claims/role` when testing
elevation, and assign the test user. Configure signing to match the toolkit's
response and assertion requirements. Use the laboratory request controls to test
fresh authentication and requested contexts supported by that Okta tenant.

The [human testing guide](HUMAN-TESTING.md) includes passing and expected-denial
OIDC and SAML scenarios for Okta and GCC High.

### OIDC issuer and diagnostic evidence

Use the issuer exactly as published in the provider discovery document, including
its path and trailing slash when present. If an older configuration reports an
issuer mismatch after upgrading, re-save the published issuer and re-enter or
explicitly clear any stored client secret when prompted. Member sign-in accepts
an authorization code response and uses PKCE for the exchange. Provider denials
remain visible in diagnostic history.

New diagnostic runs show verified ID token claims and provider UserInfo claims
in separate sections. Diagnostic rules still use the merged view when UserInfo
is available, with UserInfo taking precedence for matching names. The result
identifies when rules used only the ID token. Member access uses verified ID
token claims. Older records show unknown claim provenance.
