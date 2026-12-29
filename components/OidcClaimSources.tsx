import { ChevronDown } from "lucide-react";
import { OidcResultPanel } from "@/app/oidc/OidcResultPanel";
import type { OidcClaimEvidence } from "@/lib/oidc-claim-evidence";

const userInfoMessages = {
  not_requested: "UserInfo was not requested for this member sign-in.",
  not_available: "The provider did not supply a UserInfo endpoint or access token.",
  failed: "UserInfo could not be retrieved and checked.",
};

export function OidcClaimSources({ evidence, claims }: {
  evidence: OidcClaimEvidence | null;
  claims: Record<string, unknown>;
}) {
  if (!evidence) return <section className="space-y-3">
    <h3 className="atomic-label">Recorded claims</h3>
    <p className="text-sm text-muted-foreground">Claim sources and token header fields are unknown for this record.</p>
    <OidcResultPanel claims={claims} />
  </section>;

  return <section className="space-y-4">
    <p className="text-sm text-muted-foreground">{evidence.ruleInput === "merged"
      ? "Rules used ID token and UserInfo claims, with UserInfo taking precedence for matching names."
      : "Rules used verified ID token claims."}</p>
    <details open className="atomic-panel group min-w-0">
      <summary className="atomic-disclosure flex items-center justify-between gap-2">
        Verified ID token claims
        <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" className="shrink-0 group-open:rotate-180" />
      </summary>
      <div className="space-y-3 border-t p-3 sm:p-4">
        <p className="text-sm text-muted-foreground">Token header fields were not retained.</p>
        <OidcResultPanel claims={evidence.idToken} tokenClaims />
      </div>
    </details>
    {evidence.userInfoStatus === "returned"
      ? <details open className="atomic-panel group min-w-0">
          <summary className="atomic-disclosure flex items-center justify-between gap-2">
            UserInfo claims from the provider
            <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" className="shrink-0 group-open:rotate-180" />
          </summary>
          <div className="border-t p-3 sm:p-4"><OidcResultPanel claims={evidence.userInfo ?? {}} /></div>
        </details>
      : <p className="text-sm text-muted-foreground">{userInfoMessages[evidence.userInfoStatus]}</p>}
  </section>;
}
