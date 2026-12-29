export type OidcClaimEvidence = {
  idToken: Record<string, unknown>;
  userInfo: Record<string, unknown> | null;
  userInfoStatus: "not_requested" | "not_available" | "returned" | "failed";
  ruleInput: "id_token" | "merged";
};

export function readOidcClaimEvidence(diagnostics: string | null): OidcClaimEvidence | null {
  try {
    return JSON.parse(diagnostics ?? "{}").claimSources ?? null;
  } catch {
    return null;
  }
}
