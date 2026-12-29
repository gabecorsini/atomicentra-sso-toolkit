# Continuous Access Evaluation feasibility

Reviewed November 25, 2026, America/Denver.

## Finding

CAE is feasible as a dedicated API-client experiment. It requires an access token
for a resource that implements CAE, receiving and validating that resource's
claims challenge, and acquiring a replacement token. The toolkit currently
verifies interactive SAML assertions and OIDC ID tokens and creates its own
workspace sessions. The current release completes the feasibility investigation.
End-to-end CAE execution requires a subsequent resource-client implementation.

Microsoft documents claims challenges for Microsoft Graph and provides
application guidance for CAE-enabled resource APIs. An initial commercial-cloud
experiment should use delegated Microsoft Graph access against a chosen endpoint
with documented CAE behavior. Select the exact endpoint and least-privilege scope
with the tenant administrator before implementation. An endpoint returning an
ordinary 401 is insufficient evidence of a CAE event.

[Claims challenges and client capabilities](https://learn.microsoft.com/en-us/entra/identity-platform/claims-challenge)

## Cloud support

| Cloud | Documented observation | Remaining verification |
| --- | --- | --- |
| Commercial | Microsoft documents CAE-enabled APIs, Graph claims challenges, and client capability `cp1`. | Verify the selected API, delegated scope, tenant policy, and critical event with a test account. |
| GCC High / DOD | Microsoft explicitly documents CAE availability for Exchange Online in Azure Government tenants. | Verify a supported Exchange operation, authority and resource audience, tenant licensing, scopes, and challenge behavior. Graph endpoint availability alone does not establish CAE support for that endpoint. |

[Microsoft's CAE service support](https://learn.microsoft.com/en-us/entra/identity/conditional-access/concept-continuous-access-evaluation)

## Implementation requirements

1. Register the toolkit as an API client for the selected tenant and cloud. Obtain
   consent for the chosen delegated scope. Use a dedicated test account and
   resource operation with minimal data exposure.
2. Add bounded, server-side access-token handling for this experiment and an
   allowlisted resource destination. Keep tokens out of browser logs, test
   records, and exports. Define token deletion and session expiry behavior.
3. Parse a trusted resource's `401` and `WWW-Authenticate` header. Recognize
   `insufficient_claims`, validate the challenge structure and size, and use
   the configured tenant authority for the new authorization flow.
4. Acquire a new token with the returned claims request, preserve PKCE, state,
   and nonce, then retry the chosen API call at most once. Surface a second
   challenge as a recorded outcome. Prevent parallel refresh and retry loops.
5. After challenge handling works, advertise capability `cp1` through the
   `access_token.xms_cc` claims request. Test the complete flow using a synthetic
   resource before a live tenant experiment.
6. Record the API outcome, challenge category, policy event time, and elapsed
   time using sanitized evidence. Keep workspace-session revocation and token
   expiration identifiable as distinct observations.

[Application resilience and CAE](https://learn.microsoft.com/en-us/entra/identity-platform/app-resilience-continuous-access-evaluation)

## Live experiment prerequisites

A tenant administrator must provide a registered app, approved scopes, a supported
resource operation, a test user, and permission to exercise a chosen critical
event. Critical events can take time to propagate. Record the observation interval
and compare it with Microsoft's current service documentation.

This workspace has no tenant credentials or resource API configuration. Those
are the concrete blockers for a live CAE result. The [human testing guide](HUMAN-TESTING.md)
tracks the feasibility review and the evidence needed for future implementation.
