import { identityClaimValues } from "@/lib/authentication-evidence";
import { readOidcClaimEvidence } from "@/lib/oidc-claim-evidence";

export const sandboxPersonas = ["denied", "editor", "viewer"] as const;
export type SandboxPersona = typeof sandboxPersonas[number];
export type SandboxRule = { claim: "roles" | "groups"; value: string };
export type SandboxRules = Record<SandboxPersona, SandboxRule>;

type Evidence = {
  protocol: "oidc" | "saml";
  flow: string;
  validationStatus: string;
  detailExpiresAt: string | null;
  diagnosticsJson: string | null;
  claimsJson: string;
};

function verifiedClaims(evidence: Evidence) {
  try {
    const claims = evidence.protocol === "oidc"
      ? readOidcClaimEvidence(evidence.diagnosticsJson)?.idToken
      : JSON.parse(evidence.claimsJson);
    return claims && typeof claims === "object" && !Array.isArray(claims) ? claims as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

export function simulatePersona(evidence: Evidence, rules: SandboxRules, now = Date.now()): { persona: SandboxPersona | "unknown"; reason: string } {
  if (evidence.flow !== "test" || evidence.validationStatus !== "verified" || !(Date.parse(evidence.detailExpiresAt ?? "") > now)) {
    return { persona: "unknown", reason: "Use a verified diagnostic test with current detailed evidence." };
  }
  const claims = verifiedClaims(evidence);
  if (!claims) return { persona: "unknown", reason: "This test lacks the verified assertion or ID token claims needed for a preview." };
  const identity = identityClaimValues(claims);
  const configured = sandboxPersonas.filter(persona => rules[persona].value.trim());
  if (!configured.length) return { persona: "unknown", reason: "Enter at least one role value or group ID to evaluate." };

  for (const persona of configured) {
    const { claim, value } = rules[persona];
    const claimName = claim === "groups" ? "group" : "app role";
    if (claim === "groups" && identity.groupOverage) {
      return { persona: "unknown", reason: "The provider reported group overage. This preview cannot establish group membership." };
    }
    const received = identity[claim];
    const values = typeof received === "string" ? [received] : received;
    if (!Array.isArray(values) || values.some(item => typeof item !== "string")) {
      return { persona: "unknown", reason: `The verified evidence lacks a usable ${claimName} claim for the ${persona} rule.` };
    }
    if (values.includes(value.trim())) return { persona, reason: `A verified ${claimName} value matched the ${persona} rule exactly.` };
  }
  return { persona: "denied", reason: "None of the configured rules matched the verified claims." };
}
