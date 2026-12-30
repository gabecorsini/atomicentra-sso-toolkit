import { samlAcrNotApplicable } from "@/lib/authentication-evidence";

type Evidence = {
  source?: string; roles?: unknown; groups?: unknown; groupOverage?: boolean;
  amr?: unknown; acr?: unknown; authTime?: unknown; issuedAt?: unknown; expiresAt?: unknown;
  samlContext?: unknown; samlNotBefore?: unknown; samlNotOnOrAfter?: unknown;
};
type Access = {
  allowed?: boolean; admin?: boolean; owner?: boolean; adminAssigned?: boolean; ownerAssigned?: boolean;
  requiredRole?: string; requiredClaimsPassed?: boolean; issuedRoles?: unknown; sessionExpires?: string; recordedAt?: string;
};
function display(value: unknown) {
  if (value === null || value === undefined) return "Unknown / not returned";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return typeof value === "string" ? value : JSON.stringify(value);
}
function acrObservation(authentication: Evidence) {
  if (authentication.source === "Verified SAML assertion" && (authentication.acr === null || authentication.acr === undefined)) {
    return samlAcrNotApplicable;
  }
  return authentication.acr;
}
function timestamp(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? new Date(value * 1000).toISOString() : value;
}

export function AuthenticationEvidence({ authentication, access }: { authentication?: Evidence | null; access?: Access | null }) {
  if (!authentication && !access) return null;
  const rows: [string, unknown][] = [];
  if (authentication) rows.push(
    ["Evidence source", authentication.source], ["Roles received", authentication.roles], ["Groups received", authentication.groups],
    ["Group overage indicated", authentication.groupOverage], ["Authentication methods (amr)", authentication.amr], ["Authentication context (acr/acrs)", acrObservation(authentication)],
    ["Authentication time", timestamp(authentication.authTime)], ["Token issued", timestamp(authentication.issuedAt)], ["Token expires", timestamp(authentication.expiresAt)],
    ["SAML authentication context", authentication.samlContext], ["SAML valid from", authentication.samlNotBefore], ["SAML valid until", authentication.samlNotOnOrAfter],
  );
  if (access) rows.push(
    ["Access recorded", access.recordedAt], ["Member access allowed", access.allowed], ["Administrator access", access.admin], ["Owner access", access.owner],
    ["Local Admin assignment", access.adminAssigned], ["Local Owner assignment", access.ownerAssigned], ["Required IdP role", access.requiredRole],
    ["Required claim checks passed", access.requiredClaimsPassed], ["Session expires", access.sessionExpires],
  );
  return <section className="space-y-3">
    <h3 className="text-lg font-semibold">Authentication and workspace access evidence</h3>
    <table className="w-full table-fixed text-left text-sm"><thead><tr><th scope="col">Check</th><th scope="col">Observation</th></tr></thead><tbody>{rows.map(([label, value]) => <tr key={label} className="border-t align-top"><th scope="row" className="py-2 font-normal">{label}</th><td className="break-words py-2">{display(value)}</td></tr>)}</tbody></table>
    <p>Workspace elevation requires passing required claims, the configured IdP role, and a local assignment. Observations describe this sign-in at the recorded time.</p>
    <p>For PIM, compare a regular sign-in, activation followed by a fresh sign-in, and deactivation followed by a fresh sign-in. Existing elevated sessions expire according to the displayed lifetime.</p>
    {authentication?.groupOverage && <p role="status">The provider indicated group overage. The complete group list requires a separately authorized provider lookup.</p>}
    <p>To verify Conditional Access and MFA policy evaluation, open Entra sign-in logs, locate this user and application at the recorded time, and inspect Authentication Details and Conditional Access. Correlate provider request IDs when available. Returned authentication claims can be absent or provider-specific.</p>
  </section>;
}
