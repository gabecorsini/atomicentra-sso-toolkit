import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

function Alert({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      role="alert"
      className={cn("w-full rounded-md border px-4 py-3", className)}
      {...props}
    />
  );
}

function AlertDescription({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("text-sm", className)} {...props} />;
}

export { Alert, AlertDescription };
