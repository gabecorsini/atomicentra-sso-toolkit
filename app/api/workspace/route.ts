import { getToolkitOrigin } from "@/lib/toolkit-origin";
import { NextRequest, NextResponse } from "next/server";
import { workspaceAdminAuth } from "@/lib/workspace-admin";
import { db } from "@/db";
import { workspaces } from "@/db/schema";
import { eq } from "drizzle-orm";
import { enforceSameOrigin } from "@/lib/csrf";
import { touchWorkspaceActivity } from "@/lib/workspace-activity";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await workspaceAdminAuth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const workspaceId = (session.user as any).workspaceId as string | undefined;
  if (!workspaceId) return NextResponse.json({ error: "No workspace" }, { status: 400 });

  const rows = await db
    .select({ id: workspaces.id, name: workspaces.name, slug: workspaces.slug })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (!rows.length) return NextResponse.json({ error: "Workspace not found" }, { status: 404 });

  const baseUrl = getToolkitOrigin() ?? "";
  return NextResponse.json({ ...rows[0], baseUrl, isOwner: session.isOwner });
}

export async function PATCH(req: NextRequest) {
  const session = await workspaceAdminAuth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const workspaceId = (session.user as any).workspaceId as string | undefined;
  if (!workspaceId) return NextResponse.json({ error: "No workspace" }, { status: 400 });

  const csrfError = enforceSameOrigin(req);
  if (csrfError) return csrfError;

  const body = await req.json().catch(() => ({}));
  const name = String(body?.name ?? "").trim();
  if (!name) return NextResponse.json({ error: "name is required" }, { status: 400 });

  await db.update(workspaces).set({ name }).where(eq(workspaces.id, workspaceId));
  await touchWorkspaceActivity(workspaceId);

  const updated = await db
    .select({ id: workspaces.id, name: workspaces.name, slug: workspaces.slug })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  return NextResponse.json(updated[0]);
}
