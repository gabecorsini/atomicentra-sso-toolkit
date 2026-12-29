"use client";

import * as React from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";

type AccordionType = "single" | "multiple";

interface AccordionContextValue {
  type: AccordionType;
  value: string[];
  toggleValue: (itemValue: string) => void;
}

const AccordionContext = React.createContext<AccordionContextValue | null>(null);

function useAccordionContext() {
  const context = React.useContext(AccordionContext);
  if (!context) {
    throw new Error("Accordion components must be used inside <Accordion>");
  }
  return context;
}

interface AccordionProps {
  type?: AccordionType;
  className?: string;
  children: React.ReactNode;
  defaultValue?: string | string[];
}

function Accordion({ type = "single", className, children, defaultValue }: AccordionProps) {
  const initialValue = React.useMemo(() => {
    if (Array.isArray(defaultValue)) return defaultValue;
    if (typeof defaultValue === "string" && defaultValue.length > 0) return [defaultValue];
    return [];
  }, [defaultValue]);

  const [openItems, setOpenItems] = React.useState<string[]>(initialValue);

  const toggleValue = React.useCallback(
    (itemValue: string) => {
      setOpenItems((current) => {
        const isOpen = current.includes(itemValue);
        if (type === "single") {
          return isOpen ? [] : [itemValue];
        }
        return isOpen ? current.filter((v) => v !== itemValue) : [...current, itemValue];
      });
    },
    [type]
  );

  return (
    <AccordionContext.Provider value={{ type, value: openItems, toggleValue }}>
      <div className={cn("w-full", className)}>{children}</div>
    </AccordionContext.Provider>
  );
}

interface AccordionItemContextValue {
  value: string;
  open: boolean;
}

const AccordionItemContext = React.createContext<AccordionItemContextValue | null>(null);

function useAccordionItemContext() {
  const context = React.useContext(AccordionItemContext);
  if (!context) {
    throw new Error("AccordionTrigger and AccordionContent must be used inside <AccordionItem>");
  }
  return context;
}

interface AccordionItemProps {
  value: string;
  className?: string;
  children: React.ReactNode;
}

function AccordionItem({ value, className, children }: AccordionItemProps) {
  const { value: openValues } = useAccordionContext();
  const isOpen = openValues.includes(value);

  return (
    <AccordionItemContext.Provider value={{ value, open: isOpen }}>
      <div className={cn("border-b last:border-0", className)}>{children}</div>
    </AccordionItemContext.Provider>
  );
}

interface AccordionTriggerProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode;
}

function AccordionTrigger({ className, children, ...props }: AccordionTriggerProps) {
  const { toggleValue } = useAccordionContext();
  const item = useAccordionItemContext();

  return (
    <button
      type="button"
      className={cn(
        "flex w-full items-center justify-between gap-2 py-3 text-left text-sm font-medium transition-colors hover:text-foreground/80",
        className
      )}
      onClick={() => toggleValue(item.value)}
      aria-expanded={item.open}
      {...props}
    >
      {children}
      <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", item.open && "rotate-180")} />
    </button>
  );
}

interface AccordionContentProps {
  className?: string;
  children: React.ReactNode;
}

function AccordionContent({ className, children }: AccordionContentProps) {
  const item = useAccordionItemContext();

  if (!item.open) return null;

  return <div className={cn("pb-3 pt-1", className)}>{children}</div>;
}

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent };