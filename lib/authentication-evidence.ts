export function identityClaimValues(claims: Record<string, unknown>) {
  const roleClaim = "http://schemas.microsoft.com/ws/2008/06/identity/claims/role";
  const groupClaim = "http://schemas.microsoft.com/ws/2008/06/identity/claims/groups";
  const names = claims._claim_names;
  return {
    roles: claims.roles ?? claims[roleClaim],
    groups: claims.groups ?? claims[groupClaim],
    groupOverage: Boolean(claims.hasgroups || claims["http://schemas.microsoft.com/claims/groups.link"]
      || (names && typeof names === "object" && "groups" in names)),
  };
}

export function authenticationEvidence(claims: Record<string, unknown>, samlMeta?: Record<string, unknown>) {
  const { roles, groups, groupOverage } = identityClaimValues(claims);
  return {
    roles: roles ?? [],
    groups: groups ?? [],
    groupOverage,
    amr: claims.amr ?? null, acr: claims.acr ?? claims.acrs ?? null,
    authTime: claims.auth_time ?? samlMeta?.authnInstant ?? null, issuedAt: claims.iat ?? null, expiresAt: claims.exp ?? null,
    samlContext: samlMeta?.authnContextClassRef ?? null,
    samlNotBefore: samlMeta?.notBefore ?? null, samlNotOnOrAfter: samlMeta?.notOnOrAfter ?? null,
    source: samlMeta ? "Verified SAML assertion" : "Verified OIDC ID token",
    conditionalAccess: "Policy evaluation is available in the provider's sign-in logs. These claims describe the evidence returned to this app.",
  };
}
