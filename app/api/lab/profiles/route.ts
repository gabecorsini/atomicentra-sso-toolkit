import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { configProfiles, oidcConfigs, samlConfigs } from "@/db/schema";
import { workspaceAdminAuth } from "@/lib/workspace-admin";
import { enforceSameOrigin } from "@/lib/csrf";
import { bumpWorkspacePolicy } from "@/lib/workspace-sso";
import { configurationSnapshot } from "@/lib/test-evidence";
import { parseRequestOptions } from "@/lib/request-options";

export async function GET() {
  const session = await workspaceAdminAuth();
  const workspaceId = (session?.user as { workspaceId?: string } | undefined)?.workspaceId;
  if (!workspaceId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const profiles = await db.select({ id: configProfiles.id, name: configProfiles.name, protocol: configProfiles.protocol, createdAt: configProfiles.createdAt }).from(configProfiles).where(eq(configProfiles.workspaceId, workspaceId));
  const [oidc] = await db.select().from(oidcConfigs).where(eq(oidcConfigs.workspaceId, workspaceId)).limit(1);
  const [saml] = await db.select().from(samlConfigs).where(eq(samlConfigs.workspaceId, workspaceId)).limit(1);
  return NextResponse.json({ profiles, isOwner: Boolean(session?.isOwner), oidc: oidc ? configurationSnapshot(oidc) : null, saml: saml ? configurationSnapshot(saml) : null });
}

export async function POST(req: NextRequest) {
  const session = await workspaceAdminAuth({ ownerOnly: true });
  const workspaceId = (session?.user as { workspaceId?: string } | undefined)?.workspaceId;
  if (!workspaceId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const csrf = enforceSameOrigin(req);
  if (csrf) return csrf;
  const body = await req.json().catch(() => null);
  if (!body || !["oidc", "saml"].includes(body.protocol)) return NextResponse.json({ error: "Choose a protocol." }, { status: 400 });
  const protocol = body.protocol as "oidc" | "saml";
  // Keep the two typed query paths explicit so configuration columns cannot cross protocols.
  const [current] = protocol === "oidc"
    ? await db.select().from(oidcConfigs).where(eq(oidcConfigs.workspaceId, workspaceId)).limit(1)
    : await db.select().from(samlConfigs).where(eq(samlConfigs.workspaceId, workspaceId)).limit(1);
  if (!current) return NextResponse.json({ error: "Configure this provider first." }, { status: 400 });
  if (body.action === "save") {
    const name = String(body.name ?? "").trim();
    if (!name || name.length > 100) return NextResponse.json({ error: "Use a profile name of 1–100 characters." }, { status: 400 });
    const { id, workspaceId: _workspaceId, createdAt, updatedAt, activeProfileId, ...settings } = current;
    void id; void _workspaceId; void createdAt; void updatedAt; void activeProfileId;
    await db.insert(configProfiles).values({ id: crypto.randomUUID(), workspaceId, protocol, name, settingsJson: JSON.stringify({ ...settings, name }) });
    return NextResponse.json({ saved: true });
  }
  let values: Record<string, unknown>;
  if (body.action === "activate") {
    const [profile] = await db.select().from(configProfiles).where(and(eq(configProfiles.id, String(body.id ?? "")), eq(configProfiles.workspaceId, workspaceId), eq(configProfiles.protocol, protocol))).limit(1);
    if (!profile) return NextResponse.json({ error: "Profile not found." }, { status: 404 });
    values = { ...JSON.parse(profile.settingsJson), activeProfileId: profile.id, updatedAt: new Date() };
  } else if (body.action === "options") {
    try { values = { requestOptionsJson: JSON.stringify(parseRequestOptions(protocol, body.options)), updatedAt: new Date() }; }
    catch { return NextResponse.json({ error: "Invalid request options. Check the field values and JSON structure." }, { status: 400 }); }
  } else return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  const save = protocol === "oidc"
    ? db.update(oidcConfigs).set(values).where(and(eq(oidcConfigs.workspaceId, workspaceId), eq(oidcConfigs.id, current.id)))
    : db.update(samlConfigs).set(values).where(and(eq(samlConfigs.workspaceId, workspaceId), eq(samlConfigs.id, current.id)));
  await db.batch([save, bumpWorkspacePolicy(workspaceId)]);
  return NextResponse.json({ saved: true, requiresFreshSignIn: true });
}
