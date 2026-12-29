import { NextRequest, NextResponse } from "next/server";
import { workspaceAdminAuth } from "@/lib/workspace-admin";
import { db } from "@/db";
import { claimRules } from "@/db/schema";
import { and, asc, eq } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { bumpWorkspacePolicy } from "@/lib/workspace-sso";
import { validClaimExpectation } from "@/lib/assertions";
import { enforceSameOrigin } from "@/lib/csrf";

export const dynamic = "force-dynamic";

const ALLOWED_PROTOCOLS = new Set(["saml", "oidc", "both"]);
const ALLOWED_OPERATORS = new Set(["equals", "contains", "startsWith", "regex", "exists"]);

function getWorkspaceIdFromSession(session: any): string | undefined {
  return (session?.user as any)?.workspaceId as string | undefined;
}

export async function GET() {
  const session = await workspaceAdminAuth();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const workspaceId = getWorkspaceIdFromSession(session);
  if (!workspaceId) {
    return NextResponse.json({ error: "No workspace" }, { status: 400 });
  }

  const rows = await db
    .select()
    .from(claimRules)
    .where(eq(claimRules.workspaceId, workspaceId))
    .orderBy(asc(claimRules.order), asc(claimRules.createdAt));

  return NextResponse.json({ rules: rows });
}

export async function POST(req: NextRequest) {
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

  const body = await req.json().catch(() => ({}));
  const protocol = String(body?.protocol ?? "both");
  const claimName = String(body?.claimName ?? "").trim();
  const operator = String(body?.operator ?? "exists");
  const expectedValue = body?.expectedValue == null ? null : String(body.expectedValue);
  const required = body?.required !== undefined ? Boolean(body.required) : true;
  const description = body?.description ? String(body.description) : null;
  const order = Number.isFinite(Number(body?.order)) ? Number(body.order) : 0;

  if (!ALLOWED_PROTOCOLS.has(protocol)) {
    return NextResponse.json({ error: "Invalid protocol" }, { status: 400 });
  }
  if (!claimName) {
    return NextResponse.json({ error: "claimName is required" }, { status: 400 });
  }
  if (!ALLOWED_OPERATORS.has(operator)) {
    return NextResponse.json({ error: "Invalid operator" }, { status: 400 });
  }

  if (!validClaimExpectation(operator, expectedValue)) {
    return NextResponse.json({ error: "Enter a nonempty expected value or a valid supported regex." }, { status: 400 });
  }

  const id = uuidv4();
  await db.batch([db.insert(claimRules).values({
    id,
    workspaceId,
    protocol: protocol as "saml" | "oidc" | "both",
    claimName,
    operator: operator as "equals" | "contains" | "startsWith" | "regex" | "exists",
    expectedValue,
    required,
    description,
    order,
  }), bumpWorkspacePolicy(workspaceId)]);

  const created = await db
    .select()
    .from(claimRules)
    .where(and(eq(claimRules.id, id), eq(claimRules.workspaceId, workspaceId)))
    .limit(1);

  return NextResponse.json({ rule: created[0] }, { status: 201 });
}

export async function PUT(req: NextRequest) {
  const session = await workspaceAdminAuth({ ownerOnly: true });
  const workspaceId = getWorkspaceIdFromSession(session);
  if (!workspaceId) return NextResponse.json({ error: "Workspace owner access is required" }, { status: 403 });
  const csrfError = enforceSameOrigin(req);
  if (csrfError) return csrfError;

  const body = await req.json().catch(() => null);
  const protocol = body?.protocol;
  if ((protocol !== "saml" && protocol !== "oidc") || !Array.isArray(body?.rules) || body.rules.length > 100) {
    return NextResponse.json({ error: "Invalid rule list" }, { status: 400 });
  }

  const scope = eq(claimRules.workspaceId, workspaceId);
  const existing = (await db.select().from(claimRules).where(scope))
    .filter((rule) => rule.protocol === protocol || rule.protocol === "both");
  const byId = new Map(existing.map((rule) => [rule.id, rule]));
  const seen = new Set<string>();
  const rules: ((typeof claimRules.$inferInsert) & { id: string })[] = [];
  for (const [order, rule] of body.rules.entries()) {
    const claimName = typeof rule?.claimName === "string" ? rule.claimName.trim() : "";
    const operator = rule?.operator as typeof claimRules.$inferInsert.operator;
    const expectedValue = typeof rule?.expectedValue === "string" ? rule.expectedValue : null;
    const previous = byId.get(rule?.id);
    const id = previous?.id ?? uuidv4();
    if (!claimName || claimName.length > 1024 || !operator || !ALLOWED_OPERATORS.has(operator)
      || !validClaimExpectation(operator, expectedValue) || seen.has(id)) {
      return NextResponse.json({ error: `Invalid rule at position ${order + 1}` }, { status: 400 });
    }
    seen.add(id);
    rules.push({
      id, workspaceId, protocol: previous?.protocol ?? protocol, claimName, operator, expectedValue,
      required: previous?.required ?? true, description: previous?.description, order,
    });
  }

  const writes = [
    ...existing.filter((rule) => !seen.has(rule.id)).map((rule) =>
      db.delete(claimRules).where(and(scope, eq(claimRules.id, rule.id)))
    ),
    ...rules.map(({ id, workspaceId, ...rule }) => byId.has(id)
      ? db.update(claimRules).set(rule).where(and(scope, eq(claimRules.id, id)))
      : db.insert(claimRules).values({ id, workspaceId, ...rule })),
  ];
  await db.batch([bumpWorkspacePolicy(workspaceId), ...writes]);
  return NextResponse.json({ rules });
}
