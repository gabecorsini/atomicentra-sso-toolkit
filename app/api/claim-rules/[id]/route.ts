import { NextRequest, NextResponse } from "next/server";
import { workspaceAdminAuth } from "@/lib/workspace-admin";
import { db } from "@/db";
import { claimRules } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { bumpWorkspacePolicy } from "@/lib/workspace-sso";
import { validClaimExpectation } from "@/lib/assertions";
import { enforceSameOrigin } from "@/lib/csrf";

export const dynamic = "force-dynamic";

const ALLOWED_PROTOCOLS = new Set(["saml", "oidc", "both"]);
const ALLOWED_OPERATORS = new Set(["equals", "contains", "startsWith", "regex", "exists"]);

function getWorkspaceIdFromSession(session: any): string | undefined {
  return (session?.user as any)?.workspaceId as string | undefined;
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const session = await workspaceAdminAuth({ ownerOnly: true });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const workspaceId = getWorkspaceIdFromSession(session);
  if (!workspaceId) {
    return NextResponse.json({ error: "No workspace" }, { status: 400 });
  }

  const csrfError = enforceSameOrigin(req);
  if (csrfError) return csrfError;

  const scope = and(eq(claimRules.id, id), eq(claimRules.workspaceId, workspaceId));
  const [current] = await db.select().from(claimRules).where(scope).limit(1);
  if (!current) return NextResponse.json({ error: "Rule not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const patch: Record<string, unknown> = {};

  if (body?.protocol !== undefined) {
    const protocol = String(body.protocol);
    if (!ALLOWED_PROTOCOLS.has(protocol)) {
      return NextResponse.json({ error: "Invalid protocol" }, { status: 400 });
    }
    patch.protocol = protocol;
  }

  if (body?.claimName !== undefined) {
    const claimName = String(body.claimName).trim();
    if (!claimName) {
      return NextResponse.json({ error: "claimName cannot be empty" }, { status: 400 });
    }
    patch.claimName = claimName;
  }

  if (body?.operator !== undefined) {
    const operator = String(body.operator);
    if (!ALLOWED_OPERATORS.has(operator)) {
      return NextResponse.json({ error: "Invalid operator" }, { status: 400 });
    }
    patch.operator = operator;
  }

  if (body?.expectedValue !== undefined) {
    patch.expectedValue = body.expectedValue === null ? null : String(body.expectedValue);
  }

  if (body?.required !== undefined) {
    patch.required = Boolean(body.required);
  }

  if (body?.description !== undefined) {
    patch.description = body.description === null ? null : String(body.description);
  }

  if (body?.order !== undefined) {
    const order = Number(body.order);
    if (!Number.isFinite(order)) {
      return NextResponse.json({ error: "order must be a number" }, { status: 400 });
    }
    patch.order = order;
  }

  if (!Object.keys(patch).length) {
    return NextResponse.json({ error: "No fields to update" }, { status: 400 });
  }

  const operator = (patch.operator as string | undefined) ?? current.operator;
  const expected = ("expectedValue" in patch ? patch.expectedValue : current.expectedValue) as string | null;
  if (!validClaimExpectation(operator, expected)) {
    return NextResponse.json({ error: "Enter a nonempty expected value or a valid supported regex." }, { status: 400 });
  }

  await db.batch([db.update(claimRules).set(patch).where(scope), bumpWorkspacePolicy(workspaceId)]);

  const updated = await db
    .select()
    .from(claimRules)
    .where(and(eq(claimRules.id, id), eq(claimRules.workspaceId, workspaceId)))
    .limit(1);

  if (!updated.length) {
    return NextResponse.json({ error: "Rule not found" }, { status: 404 });
  }

  return NextResponse.json({ rule: updated[0] });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const session = await workspaceAdminAuth({ ownerOnly: true });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const workspaceId = getWorkspaceIdFromSession(session);
  if (!workspaceId) {
    return NextResponse.json({ error: "No workspace" }, { status: 400 });
  }

  const csrfError = enforceSameOrigin(req);
  if (csrfError) return csrfError;

  const existing = await db
    .select({ id: claimRules.id })
    .from(claimRules)
    .where(and(eq(claimRules.id, id), eq(claimRules.workspaceId, workspaceId)))
    .limit(1);

  if (!existing.length) {
    return NextResponse.json({ error: "Rule not found" }, { status: 404 });
  }

  await db.batch([
    db.delete(claimRules).where(and(eq(claimRules.id, id), eq(claimRules.workspaceId, workspaceId))),
    bumpWorkspacePolicy(workspaceId),
  ]);

  return NextResponse.json({ success: true });
}
