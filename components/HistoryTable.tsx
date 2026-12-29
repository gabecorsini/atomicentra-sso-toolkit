import Link from "next/link";
import { attemptVerdict } from "@/lib/attempt-verdict";

type Attempt = {
  id: string;
  createdAt: Date;
  protocol: string;
  flow: string;
  validationStatus: string;
  overallPass: boolean;
  accessAllowed: number | null;
  errorMessage: string | null;
};

export function HistoryTable({ attempts }: { attempts: Attempt[] }) {
  return (
    <ul aria-label="Authentication attempts" className="atomic-panel divide-y">
      {attempts.map((attempt) => {
        const accessAllowed = attempt.accessAllowed === 0 ? false : attempt.accessAllowed === 1 ? true : undefined;
        const verdict = attemptVerdict({ ...attempt, accessAllowed });
        return (
          <li key={attempt.id} className="grid min-w-0 gap-3 p-4 sm:grid-cols-[12rem_minmax(0,1fr)_auto] sm:items-center">
            <div className="flex flex-wrap items-center gap-2">
              <span className="atomic-status">{attempt.protocol}</span>
              <span className="text-xs text-muted-foreground">{attempt.flow === "member" ? "Member sign-in" : "Diagnostic test"}</span>
              <time dateTime={attempt.createdAt.toISOString()} className="w-full font-mono text-xs text-muted-foreground">
                {attempt.createdAt.toLocaleString()}
              </time>
            </div>
            <div className="min-w-0 space-y-2">
              <span className="atomic-status" data-tone={verdict.tone}>{verdict.label}</span>
              {attempt.errorMessage && <p className="break-words text-sm text-muted-foreground">{attempt.errorMessage}</p>}
            </div>
            <Link prefetch={false} href={`/inspector?attemptId=${encodeURIComponent(attempt.id)}`} className="atomic-button min-h-11 justify-self-start">
              Inspect result
              <span className="sr-only"> from {attempt.createdAt.toLocaleString()}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
