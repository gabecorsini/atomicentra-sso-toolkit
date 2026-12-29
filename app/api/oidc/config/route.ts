import { NextRequest, NextResponse } from "next/server";
import { workspaceAdminAuth } from "@/lib/workspace-admin";
import { db } from "@/db";
import { oidcConfigs } from "@/db/schema";
import { eq } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { publicHttpsUrl } from "@/lib/url-safety";
import { approvedOidcTokenUrl } from "@/lib/oidc-provider";
import { encryptSecret } from "@/lib/crypto";
import { enforceSameOrigin } from "@/lib/csrf";
import { bumpWorkspacePolicy } from "@/lib/workspace-sso";
import { touchWorkspaceActivity } from "@/lib/workspace-activity";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await workspaceAdminAuth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const workspaceId = (session.user as any).workspaceId as string | undefined;
  if (!workspaceId) return NextResponse.json({ error: "No workspace" }, { status: 400 });

  const rows = await db.select().from(oidcConfigs).where(eq(oidcConfigs.workspaceId, workspaceId)).limit(1);
  if (!rows.length) return NextResponse.json({ config: null });

  const cfg = rows[0];
  return NextResponse.json({
    config: {
      id: cfg.id,
      workspaceId: cfg.workspaceId,
      name: cfg.name,
      issuerUrl: cfg.issuerUrl,
      authorizeUrl: cfg.authorizeUrl,
      tokenUrl: cfg.tokenUrl,
      clientId: cfg.clientId,
      hasClientSecret: Boolean(cfg.clientSecretEncrypted),
      clientSecretMasked: cfg.clientSecretEncrypted ? "set" : "",
      scopes: cfg.scopes,
      responseType: cfg.responseType,
      enabled: cfg.enabled,
    },
  });
}

export async function POST(req: NextRequest) {
  const session = await workspaceAdminAuth({ ownerOnly: true });
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const workspaceId = (session.user as any).workspaceId as string | undefined;
  if (!workspaceId) return NextResponse.json({ error: "No workspace" }, { status: 400 });

  const csrfError = enforceSameOrigin(req);
  if (csrfError) return csrfError;

  const body = await req.json().catch(() => ({}));
  const issuerUrlInput = String(body?.issuerUrl ?? "").trim();
  const authorizeUrl = String(body?.authorizeUrl ?? "").trim();
  const tokenUrl = String(body?.tokenUrl ?? "").trim();
  const clientId = String(body?.clientId ?? "").trim();
  if (!clientId) {
    return NextResponse.json({ error: "clientId is required" }, { status: 400 });
  }
  if (!issuerUrlInput && (!authorizeUrl || !tokenUrl)) {
    return NextResponse.json(
      { error: "issuerUrl is required unless both authorizeUrl and tokenUrl are provided" },
      { status: 400 }
    );
  }

  let issuerUrl = issuerUrlInput;
  if (!issuerUrl) {
    let auth: URL;
    let token: URL;
    try {
      auth = new URL(authorizeUrl);
      token = new URL(tokenUrl);
    } catch {
      return NextResponse.json({ error: "authorizeUrl and tokenUrl must be valid URLs" }, { status: 400 });
    }

    const stripSuffix = (pathname: string, suffix: string) =>
      pathname.endsWith(suffix) ? pathname.slice(0, -suffix.length) : null;

    const authBasePath = stripSuffix(auth.pathname, "/authorize");
    const tokenBasePath = stripSuffix(token.pathname, "/token");

    if (!authBasePath || !tokenBasePath || auth.origin !== token.origin || authBasePath !== tokenBasePath) {
      return NextResponse.json(
        { error: "issuerUrl is required when authorizeUrl/tokenUrl are not a matching standard endpoint pair" },
        { status: 400 }
      );
    }

    issuerUrl = `${auth.origin}${authBasePath}`;
  }

  const existing = await db.select().from(oidcConfigs).where(eq(oidcConfigs.workspaceId, workspaceId)).limit(1);

  try {
    publicHttpsUrl(issuerUrl);
    if (authorizeUrl) publicHttpsUrl(authorizeUrl);
    if (tokenUrl) approvedOidcTokenUrl(issuerUrl, tokenUrl);
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }

  const previous = existing[0];
  let encrypted = previous?.clientSecretEncrypted ?? null;
  const previousIssuer = previous?.issuerUrl;
  const providerChanged = previous && (
    previousIssuer !== issuerUrl ||
    previous.authorizeUrl !== (authorizeUrl || null) ||
    previous.tokenUrl !== (tokenUrl || null) ||
    previous.clientId !== clientId
  );
  if (providerChanged && encrypted && body?.clientSecret === undefined) {
    return NextResponse.json({ error: "Enter a new client secret or explicitly clear it when changing provider settings." }, { status: 400 });
  }
  const providedSecret = body?.clientSecret === undefined ? undefined : String(body.clientSecret ?? "");
  if (providedSecret !== undefined) {
    encrypted = providedSecret ? encryptSecret(providedSecret) : null;
  }

  const payload = {
    name: String(body?.name ?? "Default"),
    issuerUrl,
    authorizeUrl: authorizeUrl || null,
    tokenUrl: tokenUrl || null,
    clientId,
    clientSecretEncrypted: encrypted,
    scopes: body?.scopes ? String(body.scopes) : "openid profile email",
    responseType: body?.responseType ? String(body.responseType) : "code",
    enabled: body?.enabled !== undefined ? Boolean(body.enabled) : true,
    updatedAt: new Date(),
  };

  const save = existing.length
    ? db.update(oidcConfigs).set(payload).where(eq(oidcConfigs.id, existing[0].id))
    : db.insert(oidcConfigs).values({ id: uuidv4(), workspaceId, ...payload });
  await db.batch([save, bumpWorkspacePolicy(workspaceId)]);

  await touchWorkspaceActivity(workspaceId);

  const rows = await db.select().from(oidcConfigs).where(eq(oidcConfigs.workspaceId, workspaceId)).limit(1);
  const cfg = rows[0];

  return NextResponse.json({
    config: {
      id: cfg.id,
      workspaceId: cfg.workspaceId,
      name: cfg.name,
      issuerUrl: cfg.issuerUrl,
      authorizeUrl: cfg.authorizeUrl,
      tokenUrl: cfg.tokenUrl,
      clientId: cfg.clientId,
      hasClientSecret: Boolean(cfg.clientSecretEncrypted),
      clientSecretMasked: cfg.clientSecretEncrypted ? "set" : "",
      scopes: cfg.scopes,
      responseType: cfg.responseType,
      enabled: cfg.enabled,
    },
  });
}
