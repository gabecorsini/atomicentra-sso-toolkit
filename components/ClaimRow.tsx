"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Copy, Check } from "lucide-react";
import { ClaimBadge, ClaimLabelWithTooltip } from "@/components/ClaimBadge";
import type { ClaimMeta } from "@/lib/oidc/claimMeta";

interface ClaimRowProps {
  claimKey: string;
  value: unknown;
  meta?: ClaimMeta;
  isCustom?: boolean;
  isExpiredClaim?: boolean;
  formatTimestamp?: boolean;
  onCopied?: (claimKey: string) => void;
}

function formatUtcDate(seconds: number): string {
  return new Date(seconds * 1000).toISOString().replace("T", " ").replace(".000Z", " UTC");
}

function renderValue(value: unknown) {
  if (value === null) return "null";
  if (typeof value === "undefined") return "undefined";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value, null, 2);
}

async function copyText(text: string) {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  throw new Error("Clipboard API unavailable");
}

export function ClaimRow({
  claimKey,
  value,
  meta,
  isCustom = false,
  isExpiredClaim = false,
  formatTimestamp = false,
  onCopied,
}: ClaimRowProps) {
  const [copied, setCopied] = useState(false);

  const copyValue = useMemo(() => {
    if (typeof value === "string") return value;
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    if (value === null) return "null";
    return JSON.stringify(value);
  }, [value]);

  const humanValue = useMemo(() => {
    if (formatTimestamp && typeof value === "number" && Number.isFinite(value)) {
      return `${formatUtcDate(value)} (${value})`;
    }
    return renderValue(value);
  }, [formatTimestamp, value]);

  const handleCopy = async () => {
    try {
      await copyText(copyValue);
      onCopied?.(claimKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      setCopied(false);
    }
  };

  const renderAsBadges = (claimKey === "groups" || claimKey === "roles") && Array.isArray(value);

  return (
    <div
      className={`grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-b px-4 py-3 text-sm last:border-b-0 sm:grid-cols-[minmax(0,11.25rem)_minmax(0,1fr)_auto] ${
        isExpiredClaim ? "bg-destructive/5" : ""
      }`}
    >
      <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-center gap-2">
          <ClaimLabelWithTooltip claimKey={claimKey} meta={meta} />
          {isCustom ? <ClaimBadge kind="custom" /> : <ClaimBadge kind="standard" />}
          {isExpiredClaim ? <ClaimBadge kind="expired" /> : null}
        </div>
        <div className="font-mono text-xs text-muted-foreground">{claimKey}</div>
      </div>

      <div className="col-span-2 row-start-2 min-w-0 whitespace-pre-wrap break-all font-mono text-xs text-muted-foreground sm:col-span-1 sm:row-start-auto">
        {renderAsBadges ? (
          <div className="flex flex-wrap gap-2">
            {(value as unknown[]).map((entry, idx) => (
              <Badge key={`${claimKey}-${idx}`} variant="outline" className="h-auto min-w-0 max-w-full whitespace-normal break-all normal-case tracking-normal">
                {String(entry)}
              </Badge>
            ))}
          </div>
        ) : (
          humanValue
        )}
      </div>

      <div className="col-start-2 row-start-1 sm:col-start-3">
        <Button
          variant="outline"
          size="icon"
          className="size-11"
          onClick={handleCopy}
          aria-label={`Copy ${claimKey}`}
          title={copied ? "Copied" : `Copy ${claimKey}`}
        >
          {copied ? <Check className="size-4" strokeWidth={1.5} /> : <Copy className="size-4" strokeWidth={1.5} />}
        </Button>
      </div>
    </div>
  );
}
