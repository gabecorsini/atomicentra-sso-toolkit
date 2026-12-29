import { workspaceAdminAuth } from "@/lib/workspace-admin";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { authAttempts } from "@/db/schema";
import { and, eq, desc, gt, sql } from "drizzle-orm";
import { attemptSummaryCutoff } from "@/lib/attempt-retention";
import Link from "next/link";
import { HistoryTable } from "@/components/HistoryTable";

export const dynamic = "force-dynamic";

export default async function HistoryPage() {
  const session = await workspaceAdminAuth();
  const workspaceId = (session?.user as { workspaceId?: string } | undefined)?.workspaceId;
  if (!workspaceId) redirect("/login");

  const attempts = await db.select({
    id: authAttempts.id,
    protocol: authAttempts.protocol,
    flow: authAttempts.flow,
    overallPass: authAttempts.overallPass,
    validationStatus: authAttempts.validationStatus,
    accessAllowed: sql<number | null>`case when json_valid(${authAttempts.diagnosticsJson}) then json_extract(${authAttempts.diagnosticsJson}, '$.access.allowed') end`,
    errorMessage: authAttempts.errorMessage,
    createdAt: authAttempts.createdAt,
  }).from(authAttempts)
    .where(and(eq(authAttempts.workspaceId, workspaceId), gt(authAttempts.createdAt, attemptSummaryCutoff())))
    .orderBy(desc(authAttempts.createdAt))
    .limit(100);

  return (
    <div className="max-w-5xl">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-[var(--atomic-text)] tracking-tight">Test History</h1>
        <p className="text-muted-foreground text-sm mt-1">Recent sign-ins for this workspace.</p>
      </div>

      {attempts.length === 0 ? (
        <div className="atomic-panel rounded-md px-6 py-16 text-center">
          <p className="text-[var(--atomic-muted)] text-sm">No test attempts yet.</p>
          <p className="text-[var(--atomic-dim)] text-xs mt-2">
            Complete a SAML or OIDC flow from the{" "}
            <Link href="/dashboard" className="text-[var(--atomic-accent)] hover:underline">
              Dashboard
            </Link>{" "}
            to see results here.
          </p>
        </div>
      ) : (
        <HistoryTable attempts={attempts} />
      )}
    </div>
  );
}
