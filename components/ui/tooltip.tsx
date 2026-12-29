"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

interface TooltipContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
}

const TooltipContext = React.createContext<TooltipContextValue | null>(null);

function useTooltipContext() {
  const context = React.useContext(TooltipContext);
  if (!context) {
    throw new Error("Tooltip components must be used inside <Tooltip>");
  }
  return context;
}

function Tooltip({
  children,
  defaultOpen = false,
  open,
  onOpenChange,
}: {
  children: React.ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [internalOpen, setInternalOpen] = React.useState(defaultOpen);
  const isControlled = typeof open === "boolean";
  const actualOpen = isControlled ? open : internalOpen;

  const setOpen = React.useCallback(
    (next: boolean) => {
      if (!isControlled) setInternalOpen(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange]
  );

  return <TooltipContext.Provider value={{ open: actualOpen, setOpen }}>{children}</TooltipContext.Provider>;
}

function TooltipTrigger({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLSpanElement>) {
  const { setOpen } = useTooltipContext();

  return (
    <span
      className={cn("inline-flex", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      {...props}
    >
      {children}
    </span>
  );
}

function TooltipContent({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const { open } = useTooltipContext();
  if (!open) return null;

  return (
    <div
      role="tooltip"
      className={cn(
        "absolute z-50 mt-1 rounded-md border border-[var(--atomic-border)] bg-[var(--atomic-panel)] px-2 py-1 text-xs text-[var(--atomic-muted)]",
        className
      )}
    >
      {children}
    </div>
  );
}

export { Tooltip, TooltipTrigger, TooltipContent };
