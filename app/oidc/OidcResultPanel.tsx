"use client";

import { useMemo, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { RawJsonToggle } from "@/components/RawJsonToggle";
import { ClaimRow } from "@/components/ClaimRow";
import { claimMeta, standardClaimOrder } from "@/lib/oidc/claimMeta";
function getKnownKeys(payload: Record<string, unknown>) {
  const ordered = standardClaimOrder.filter((k) => k in payload);
  const extras = Object.keys(payload).filter((k) => claimMeta[k] && !ordered.includes(k as (typeof standardClaimOrder)[number]));
  return [...ordered, ...extras];
}

export function OidcResultPanel({ claims: payload, tokenClaims = false }: { claims: Record<string, unknown>; tokenClaims?: boolean }) {
  const [copyToast, setCopyToast] = useState<string | null>(null);

  const standardKeys = useMemo(() => getKnownKeys(payload), [payload]);
  const customKeys = useMemo(
    () => Object.keys(payload).filter((k) => !standardKeys.includes(k)),
    [payload, standardKeys]
  );

  const nowSeconds = Math.floor(Date.now() / 1000);
  const expValue = tokenClaims && typeof payload.exp === "number" ? payload.exp : null;
  const tokenExpired = expValue !== null && Number.isFinite(expValue) && expValue < nowSeconds;

  const handleCopied = (key: string) => {
    setCopyToast(`Copied ${key}`);
    setTimeout(() => setCopyToast(null), 1500);
  };

  return (
    <div className="space-y-4">
      {copyToast ? (
        <Alert className="border-success/40 bg-success/5 text-success">
          <AlertDescription>{copyToast}</AlertDescription>
        </Alert>
      ) : null}

      {tokenExpired ? (
        <Alert className="border-destructive/50 bg-destructive/5 text-destructive">
          <AlertDescription>
            <span className="font-semibold">Token Expired.</span> The exp claim is in the past; this token is no longer valid.
          </AlertDescription>
        </Alert>
      ) : null}

      <section className="atomic-panel min-w-0">
        <div className="atomic-label border-b px-4 py-3">
          Standard Claims
        </div>
        {standardKeys.length === 0 ? (
          <div className="px-4 py-3 text-xs text-muted-foreground">No standard claims detected.</div>
        ) : (
          standardKeys.map((key) => (
            <ClaimRow
              key={`standard-${key}`}
              claimKey={key}
              value={payload[key]}
              meta={claimMeta[key]}
              formatTimestamp={key === "exp" || key === "iat"}
              isExpiredClaim={key === "exp" && tokenExpired}
              onCopied={handleCopied}
            />
          ))
        )}
      </section>

      <section className="atomic-panel min-w-0">
        <div className="atomic-label border-b px-4 py-3">
          Custom Claims
        </div>
        {customKeys.length === 0 ? (
          <div className="px-4 py-3 text-xs text-muted-foreground">No custom claims.</div>
        ) : (
          customKeys.map((key) => (
            <ClaimRow
              key={`custom-${key}`}
              claimKey={key}
              value={payload[key]}
              isCustom
              onCopied={handleCopied}
            />
          ))
        )}
      </section>

      <RawJsonToggle title="Raw JSON" value={payload} />
    </div>
  );
}
