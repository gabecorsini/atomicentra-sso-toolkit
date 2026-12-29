import { getToolkitOrigin, toolkitOriginError } from "@/lib/toolkit-origin";
import { workspaceAdminAuth } from "@/lib/workspace-admin";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { workspaces, samlConfigs, oidcConfigs } from "@/db/schema";
import { eq } from "drizzle-orm";
import Link from "next/link";
import { cookies } from "next/headers";
import { workspaceSessionCookie } from "@/lib/workspace-sso";
import { ensureOwnedWorkspace } from "@/lib/workspace-provisioning";

export default async function DashboardPage() {
  const session = await workspaceAdminAuth();
  if (!session?.user?.id) redirect("/login");

  const currentWorkspaceId = (session.user as any).workspaceId as string | undefined;
  const [currentWorkspace] = currentWorkspaceId
    ? await db.select().from(workspaces).where(eq(workspaces.id, currentWorkspaceId)).limit(1)
    : [];
  if (!currentWorkspace && (await cookies()).has(workspaceSessionCookie)) redirect("/workspace");
  const workspace = currentWorkspace ?? await ensureOwnedWorkspace({
    ...session.user,
    id: session.user.id,
  });
  const workspaceId = workspace.id;

  const saml = await db
    .select()
    .from(samlConfigs)
    .where(eq(samlConfigs.workspaceId, workspaceId));

  const oidc = await db
    .select()
    .from(oidcConfigs)
    .where(eq(oidcConfigs.workspaceId, workspaceId));

  const baseUrl = getToolkitOrigin();
  if (!baseUrl) return <p role="alert">{toolkitOriginError}</p>;

  const samlEndpoints = [
    { label: "Metadata", method: "GET", url: `${baseUrl}/sp/${workspaceId}/saml/metadata` },
    { label: "ACS", method: "POST", url: `${baseUrl}/sp/${workspaceId}/saml/acs` },
  ];

  const oidcEndpoints = [
    { label: "Initiate", method: "GET", url: `${baseUrl}/sp/${workspaceId}/oidc/initiate` },
    { label: "Callback", method: "GET", url: `${baseUrl}/sp/${workspaceId}/oidc/callback` },
  ];

  return (
    <div className="max-w-3xl">
      {/* Page header */}
      <div className="mb-8">
        <p className="text-[var(--atomic-dim)] text-[0.65rem] font-bold tracking-[0.18em] uppercase mb-1">
          Workspace
        </p>
        <h1 className="text-2xl font-bold text-[var(--atomic-text)] tracking-tight">
          {workspace.name}
        </h1>
        <p className="text-[var(--atomic-dim)] text-xs font-mono mt-1">{workspaceId}</p>
      </div>

      {/* SAML SP Endpoints */}
      <section className="mb-4">
        <p className="text-[var(--atomic-dim)] text-[0.65rem] font-bold tracking-[0.18em] uppercase mb-3">
          SAML SP Endpoints
        </p>
        <div className="atomic-panel rounded-md overflow-hidden">
          {samlEndpoints.map(({ label, method, url }, i) => (
            <div
              key={label}
              className="flex items-center gap-3 px-4 py-3 text-xs"
              style={{
                borderBottom: i < samlEndpoints.length - 1 ? "1px solid var(--atomic-border)" : undefined,
              }}
            >
              <span
                className="font-mono font-bold shrink-0 w-10 text-center text-[0.6rem] py-0.5 rounded"
                style={{
                  background: "rgba(159,183,255,0.1)",
                  color: "var(--atomic-accent)",
                  border: "1px solid rgba(159,183,255,0.2)",
                }}
              >
                {method}
              </span>
              <span className="text-[var(--atomic-muted)] font-semibold w-14 shrink-0">{label}</span>
              <code className="text-[var(--atomic-text)] font-mono break-all flex-1">{url}</code>
              <button
                onClick={undefined}
                data-copy={url}
                className="shrink-0 text-[var(--atomic-dim)] hover:text-[var(--atomic-accent)] transition-colors text-[0.65rem] font-mono"
                title="Copy"
              >
                copy
              </button>
            </div>
          ))}
        </div>
      </section>
      <div className="mb-6 flex items-center justify-between gap-3">
        <p className="text-[var(--atomic-dim)] text-[0.65rem]">Initiates SP-initiated SAML login via Entra</p>
        {saml.length > 0 ? (
          <Link prefetch={false} href={`/sp/${workspaceId}/saml/initiate`} className="btn-pill btn-pill-primary">
            Test SAML Login →
          </Link>
        ) : (
          <p className="text-[var(--atomic-dim)] text-[0.7rem]">Configure SAML to test</p>
        )}
      </div>

      {/* OIDC Endpoints */}
      <section className="mb-4">
        <p className="text-[var(--atomic-dim)] text-[0.65rem] font-bold tracking-[0.18em] uppercase mb-3">
          OIDC Endpoints
        </p>
        <div className="atomic-panel rounded-md overflow-hidden">
          {oidcEndpoints.map(({ label, method, url }, i) => (
            <div
              key={label}
              className="flex items-center gap-3 px-4 py-3 text-xs"
              style={{
                borderBottom: i < oidcEndpoints.length - 1 ? "1px solid var(--atomic-border)" : undefined,
              }}
            >
              <span
                className="font-mono font-bold shrink-0 w-10 text-center text-[0.6rem] py-0.5 rounded"
                style={{
                  background: "rgba(159,183,255,0.1)",
                  color: "var(--atomic-accent)",
                  border: "1px solid rgba(159,183,255,0.2)",
                }}
              >
                {method}
              </span>
              <span className="text-[var(--atomic-muted)] font-semibold w-14 shrink-0">{label}</span>
              <code className="text-[var(--atomic-text)] font-mono break-all flex-1">{url}</code>
              <button
                data-copy={url}
                className="shrink-0 text-[var(--atomic-dim)] hover:text-[var(--atomic-accent)] transition-colors text-[0.65rem] font-mono"
                title="Copy"
              >
                copy
              </button>
            </div>
          ))}
        </div>
      </section>
      <div className="mb-6 flex items-center justify-between gap-3">
        <p className="text-[var(--atomic-dim)] text-[0.65rem]">Initiates SP-initiated OIDC login via Entra</p>
        {oidc.length > 0 ? (
          <Link prefetch={false} href={`/sp/${workspaceId}/oidc/initiate`} className="btn-pill btn-pill-primary">
            Test OIDC Login →
          </Link>
        ) : (
          <p className="text-[var(--atomic-dim)] text-[0.7rem]">Configure OIDC to test</p>
        )}
      </div>

      {/* Quick links */}
      <div className="flex gap-3 mt-8">
        <Link href="/inspector" className="btn-pill btn-pill-primary">
          Open Inspector →
        </Link>
        <Link href="/history" className="btn-pill">
          Test History
        </Link>
      </div>
    </div>
  );
}
