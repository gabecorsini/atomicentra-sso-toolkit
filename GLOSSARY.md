# AtomicEntra — Ubiquitous Language Glossary

> Domain vocabulary for AtomicEntra, the SAML/OIDC SSO testing toolkit.
> Terms are derived directly from the codebase (schema, lib/, API routes, components).
> Use these names consistently in code, docs, issues, and conversation.

---

## Core Domain

| Term | Definition |
|------|------------|
| **Workspace** | The top-level tenant/environment owned by a user. Each workspace gets its own RSA keypair, SAML config, OIDC config, claim rules, and auth history. Identified by a UUID `id` and a URL-friendly `slug`. |
| **Slug** | The human-readable, URL-safe identifier for a workspace (e.g. `my-org`). Used in SP endpoint paths: `/sp/[workspaceId]/...`. |
| **Auth Attempt** | A single recorded SAML or OIDC authentication event — captures the raw response, extracted claims, rule results, and pass/fail verdict. Stored in `auth_attempts`. |
| **Protocol** | The SSO standard in use: `"saml"`, `"oidc"`, or `"both"`. Used to scope configs, claim rules, and auth attempt records. |

---

## SAML

| Term | Definition |
|------|------------|
| **SAMLConfig** | The IdP connection settings for a workspace's SAML integration: IdP metadata (XML or URL), entity ID, SSO URL, signing certificate, and SP-side signing preferences. Stored in `saml_configs`. |
| **IdP (Identity Provider)** | The external system (e.g. Microsoft Entra, Okta) that authenticates the user and issues a SAML assertion. Configured via `idpMetadataXml`, `idpMetadataUrl`, or individual fields. |
| **SP (Service Provider)** | AtomicEntra itself, acting as the relying party. Each workspace has its own SP endpoints under `/sp/[workspaceId]/saml/`. |
| **SP Metadata** | The XML document describing AtomicEntra's SP configuration — entity ID, ACS URL, public key. Served at `/sp/[workspaceId]/saml/metadata`. |
| **ACS (Assertion Consumer Service)** | The SP endpoint that receives the IdP's POST-bound SAMLResponse after authentication. Located at `/sp/[workspaceId]/saml/acs`. |
| **AuthnRequest** | The XML authentication request sent from AtomicEntra (SP) to the IdP to initiate SP-initiated SSO. Optionally signed. |
| **SAMLResponse** | The XML document POSTed by the IdP to the ACS URL after successful authentication. Contains the signed assertion. |
| **Assertion** | The core payload inside a SAMLResponse — contains the NameID, attributes (claims), and conditions. |
| **NameID** | The unique identifier for the authenticated user within a SAML assertion. Format controlled by `nameIdFormat` (default: `emailAddress`). |
| **NameIdFormat** | The URI specifying how the NameID is formatted (e.g. `urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress`). |
| **IdP Cert** | The X.509 certificate used to verify the IdP's signature on the SAMLResponse. Stored as PEM in `idpCert`. |
| **signRequests** | Boolean flag on SAMLConfig. When true, outbound AuthnRequests are signed with the workspace's private key. |
| **wantAssertionsSigned** | Boolean flag on SAMLConfig. When true, AtomicEntra requires the IdP to sign the inner Assertion element. |
| **wantMessageSigned** | Boolean flag on SAMLConfig. When true, AtomicEntra requires the IdP to sign the outer SAMLResponse envelope. |
| **SAMLRequestState** | A short-lived record tracking an in-flight SP-initiated AuthnRequest. Stores the `requestId` and `workspaceId` for replay protection via `InResponseTo` validation. Stored in `saml_request_states`; marked `consumedAt` when the ACS processes the response. |
| **RequestId** | The unique ID embedded in an AuthnRequest (`ID` attribute). Echoed back by the IdP as `InResponseTo` in the SAMLResponse; validated against the request state table. |
| **InResponseTo** | The field in a SAMLResponse linking it to the originating AuthnRequest. Used to prevent replay attacks. |
| **SP-initiated SSO** | SSO flow started by AtomicEntra: generates an AuthnRequest, redirects the user to the IdP, awaits a SAMLResponse at the ACS. |
| **IdP-initiated SSO** | SSO flow started by the IdP: sends a SAMLResponse directly to the ACS without a prior AuthnRequest. |

---

## OIDC

| Term | Definition |
|------|------------|
| **OIDCConfig** | The OIDC provider connection settings for a workspace: issuer URL, client ID, encrypted client secret, scopes, and response type. Stored in `oidc_configs`. |
| **Issuer** | The base URL of the OIDC provider (e.g. `https://login.microsoftonline.com/{tenant}/v2.0`). Used to discover provider metadata via the `.well-known/openid-configuration` endpoint. |
| **ClientId** | The application ID registered with the OIDC provider. Sent in the authorization request. |
| **ClientSecret** | The shared secret used to authenticate the SP to the OIDC provider's token endpoint. Stored AES-256-GCM encrypted as `clientSecretEncrypted`. |
| **Scopes** | The OIDC permission scopes requested during authorization (e.g. `openid profile email`). Determines which claims appear in the ID token. |
| **ResponseType** | The OIDC response type, typically `"code"` (authorization code flow). |
| **Authorization Code Flow** | The OIDC flow initiated at `/sp/[workspaceId]/oidc/initiate` — redirects to IdP, exchanges the returned code for tokens at `/oidc/callback`. |
| **OIDC Callback** | The redirect endpoint that receives the authorization code from the IdP and exchanges it for an ID token. Located at `/sp/[workspaceId]/oidc/callback`. |
| **ID Token** | A signed JWT returned by the OIDC token endpoint containing user identity claims. Decoded and evaluated against claim rules. |
| **PKCE / State / Nonce** | OIDC security parameters generated during initiation and stored in an encrypted cookie. Validated at callback to prevent CSRF and replay. |

---

## Claims & Assertion Rules

| Term | Definition |
|------|------------|
| **Claim** | A key-value pair extracted from a SAML assertion attribute or OIDC ID token (e.g. `email: user@example.com`, `groups: ["Admins"]`). |
| **ClaimsJson** | The JSON-serialized map of all raw claims extracted from a completed auth attempt. Stored on `authAttempts.claimsJson`. |
| **ClaimRule** | A configurable test applied to a specific claim after authentication. Defined by a `claimName`, `operator`, optional `expectedValue`, and a `required` flag. |
| **ClaimName** | The name of the claim attribute being tested (e.g. `"email"`, `"roles"`, `"groups"`). |
| **ClaimOperator** | The comparison method: `"equals"`, `"contains"`, `"startsWith"`, `"regex"`, or `"exists"`. |
| **ExpectedValue** | The value the claim is compared against (null for `"exists"` checks). |
| **Required** | Flag on a ClaimRule. When true, a failing rule causes the overall auth attempt to fail (`overallPass = false`). |
| **RuleResult** | The outcome of evaluating one ClaimRule against the actual claims: includes `pass`, `actual` value, and `expected` value. |
| **RulesResultsJson** | The JSON-serialized array of all RuleResults for an auth attempt. Stored on `authAttempts.rulesResultsJson`. |
| **OverallPass** | Boolean on `authAttempts`. True only when all `required` ClaimRules pass. The headline verdict displayed in the inspector. |
| **runAssertions** | The function in `lib/assertions.ts` that evaluates all ClaimRules against a claims map and returns a list of RuleResults plus the overall pass/fail. |

---

## Cryptography & Security

| Term | Definition |
|------|------------|
| **RSA Keypair** | A 2048-bit RSA key pair generated per workspace. The public key is used in SP metadata; the private key signs AuthnRequests. |
| **PublicKeyPem** | The workspace's RSA public key in PEM format (SPKI encoding). Included in SP metadata for IdP verification. |
| **PrivateKeyEncrypted** | The workspace's RSA private key, AES-256-GCM encrypted at rest. Format: `iv:authTag:ciphertext` (all hex). |
| **decryptPrivateKey** | Utility function in `lib/crypto.ts` that decrypts `privateKeyEncrypted` using the `SP_PRIVATE_KEY_ENC_KEY` environment variable. |
| **rotateCert** | The workspace action that generates a new RSA keypair, replacing the existing `publicKeyPem` and `privateKeyEncrypted`. Exposed via `/api/workspace/rotate-cert`. |
| **AES-256-GCM** | The symmetric encryption algorithm used to protect OIDC client secrets and SP private keys at rest. |
| **CSRF / SameOrigin** | Server-side check (`enforceSameOrigin` in `lib/csrf.ts`) applied to mutating API routes to prevent cross-site request forgery. |

---

## Rate Limiting

| Term | Definition |
|------|------------|
| **ipLimiter** | Rate limiter keyed on the requesting IP address. Protects SP endpoints from brute-force or abuse. |
| **workspaceLimiter** | Rate limiter keyed on the workspace ID. Caps per-tenant auth throughput independent of IP. |
| **checkRateLimit** | The function in `lib/ratelimit.ts` that runs both IP and workspace limiters and returns a 429 response on breach. Silently disabled when Upstash Redis env vars are absent. |

---

## Infrastructure & Configuration

| Term | Definition |
|------|------------|
| **initSamlify** | Lazy initializer in `lib/samlify.ts` that configures the samlify library with an XML validation backend (xmllint). Must run before any SAML parsing. |
| **assertValidatorShape** | Type guard that ensures the samlify validator object has an async `validate(xml)` method before binding it. |
| **assertSafePublicHttpsUrl** | Utility in `lib/url-safety.ts` that rejects non-HTTPS or private/loopback URLs — guards against SSRF in IdP metadata URL and SSO URL fields. |
| **Turso / LibSQL** | The SQLite-compatible edge database used for persistence. Accessed via Drizzle ORM. |
| **Drizzle ORM** | The TypeScript ORM used for all database queries and schema definitions. Schema defined in `db/schema.ts`. |

---

## UI & Inspection

| Term | Definition |
|------|------------|
| **Inspector** | The `/inspector` page. Lets users drill into a specific auth attempt — view raw claims, rule results, pass/fail verdict, and the raw SAMLResponse. |
| **AttemptId** | Query param on the Inspector page (`?attemptId=...`) that selects a specific `authAttempts` record to display. |
| **FreeInspector** | Component for inspecting arbitrary JWT/SAML tokens outside of recorded auth attempts. |
| **ClaimsTable** | UI component rendering a key-value table of claims extracted from an auth attempt or token. |
| **RuleEditor** | UI component for creating, editing, and deleting ClaimRules within a workspace's SAML or OIDC configuration. |
| **ProtocolBadge** | UI badge indicating the protocol (`SAML` / `OIDC`) of an auth attempt or config. |
| **TestResultBadge** | UI badge showing the pass/fail status of a ClaimRule evaluation or overall auth attempt. |
| **SetupInstructions** | UI component rendering step-by-step IdP configuration instructions (entity ID, ACS URL, metadata URL) for a workspace. |
| **History** | The `/history` page listing past auth attempts for the current user's workspaces. |
| **Dashboard** | The `/dashboard` landing page — workspace overview and quick-start navigation. |
