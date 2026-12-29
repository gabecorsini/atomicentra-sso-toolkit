import { db } from "@/db";
import { oidcConfigs, samlConfigs, workspaceSignIn, workspaces } from "@/db/schema";
import { and, eq, or } from "drizzle-orm";
import { notFound } from "next/navigation";
import Link from "next/link";

export default async function WorkspaceSignInPage({ params, searchParams }: {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const key = (await params).key.toLowerCase();
  const { error } = await searchParams;
  const [row] = await db.select({ id: workspaces.id, name: workspaces.name })
    .from(workspaceSignIn)
    .innerJoin(workspaces, eq(workspaceSignIn.workspaceId, workspaces.id))
    .where(and(eq(workspaceSignIn.enabled, true), or(eq(workspaces.id, key), eq(workspaceSignIn.domain, key)))).limit(1);
  if (!row) notFound();

  const [[oidc], [saml]] = await Promise.all([
    db.select({ enabled: oidcConfigs.enabled }).from(oidcConfigs).where(eq(oidcConfigs.workspaceId, row.id)).limit(1),
    db.select({ enabled: samlConfigs.enabled }).from(samlConfigs).where(eq(samlConfigs.workspaceId, row.id)).limit(1),
  ]);

  return (
    <main className="mx-auto max-w-lg space-y-5 p-8">
      <h1 className="text-3xl font-bold">{row.name}</h1>
      <h2 className="text-lg font-semibold">Workspace sign-in</h2>
      {error && <p role="alert">We couldn&apos;t verify this sign-in. Try again or contact your workspace administrator.</p>}
      <div className="flex flex-wrap gap-3">
        {oidc?.enabled && <Link prefetch={false} className="btn-pill btn-pill-primary" href={`/sp/${row.id}/oidc/initiate?mode=member`}>Sign in with OpenID Connect</Link>}
        {saml?.enabled && <Link prefetch={false} className="btn-pill btn-pill-primary" href={`/sp/${row.id}/saml/initiate?mode=member`}>Sign in with SAML</Link>}
        {!oidc?.enabled && !saml?.enabled && <p>Your administrator hasn&apos;t enabled a sign-in provider yet.</p>}
      </div>
    </main>
  );
}
