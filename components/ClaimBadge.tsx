"use client";

import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import type { ClaimMeta } from "@/lib/oidc/claimMeta";

interface ClaimBadgeProps {
  kind: "standard" | "custom" | "expired";
}

export function ClaimBadge({ kind }: ClaimBadgeProps) {
  if (kind === "custom") {
    return (
      <Badge variant="secondary" className="uppercase tracking-wide text-[10px]">
        custom
      </Badge>
    );
  }

  if (kind === "expired") {
    return (
      <Badge variant="destructive" className="uppercase tracking-wide text-[10px]">
        expired
      </Badge>
    );
  }

  return (
    <Badge variant="outline" className="uppercase tracking-wide text-[10px]">
      standard
    </Badge>
  );
}

interface ClaimLabelWithTooltipProps {
  claimKey: string;
  meta?: ClaimMeta;
}

export function ClaimLabelWithTooltip({ claimKey, meta }: ClaimLabelWithTooltipProps) {
  const label = meta?.label ?? claimKey;
  const description = meta?.description;

  if (!description) {
    return <span className="font-medium text-[var(--atomic-text)]">{label}</span>;
  }

  return (
    <span className="relative inline-flex">
      <Tooltip>
        <TooltipTrigger className="inline-flex cursor-help items-center font-medium text-[var(--atomic-text)] underline decoration-dotted underline-offset-4">
          {label}
        </TooltipTrigger>
        <TooltipContent>{description}</TooltipContent>
      </Tooltip>
    </span>
  );
}
