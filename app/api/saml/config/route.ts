import { NextRequest, NextResponse } from "next/server";
import { workspaceAdminAuth } from "@/lib/workspace-admin";
import { db } from "@/db";
import { samlConfigs } from "@/db/schema";
import { eq } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { enforceSameOrigin } from "@/lib/csrf";
import { assertSafePublicHttpsUrl } from "@/lib/url-safety";
import { bumpWorkspacePolicy } from "@/lib/workspace-sso";
import { loadSamlIdp, SamlMetadataError, samlRequestSigningRequired } from "@/lib/saml-idp-metadata";
import { touchWorkspaceActivity } from "@/lib/workspace-activity";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await workspaceAdminAuth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const workspaceId = (session.user as any).workspaceId as string | undefined;
  if (!workspaceId) return NextResponse.json({ error: "No workspace" }, { status: 400 });

  const rows = await db.select().from(samlConfigs).where(eq(samlConfigs.workspaceId, workspaceId)).limit(1);
  if (!rows.length) return NextResponse.json({ config: null });

  const cfg = rows[0];
  return NextResponse.json({
    config: {
      id: cfg.id,
      workspaceId: cfg.workspaceId,
      name: cfg.name,
      idpEntityId: cfg.idpEntityId,
      idpSsoUrl: cfg.idpSsoUrl,
      idpCert: cfg.idpCert,
      idpMetadataXml: cfg.idpMetadataXml,
      idpMetadataUrl: cfg.idpMetadataUrl,
      signRequests: cfg.signRequests,
      wantAssertionsSigned: cfg.wantAssertionsSigned,
      wantMessageSigned: cfg.wantMessageSigned ?? false,
      wantEncryptedAssertions: cfg.wantEncryptedAssertions ?? false,
      nameIdFormat: cfg.nameIdFormat,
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
  const requestedSigning = body?.signRequests;
  if (requestedSigning !== undefined && typeof requestedSigning !== "boolean") {
    return NextResponse.json({ error: "Sign authentication requests must be true or false." }, { status: 400 });
  }

  const idpMetadataUrl = body?.idpMetadataUrl ? String(body.idpMetadataUrl).trim() || null : null;
  const idpSsoUrl = body?.idpSsoUrl ? String(body.idpSsoUrl) : null;
  try {
    if (idpMetadataUrl) {
      await assertSafePublicHttpsUrl(idpMetadataUrl);
    }
    if (idpSsoUrl) {
      await assertSafePublicHttpsUrl(idpSsoUrl);
    }
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? "Invalid SAML URL" }, { status: 400 });
  }

  const payload = {
    name: String(body?.name ?? "Default"),
    idpEntityId: body?.idpEntityId ? String(body.idpEntityId) : null,
    idpSsoUrl,
    idpCert: body?.idpCert ? String(body.idpCert) : null,
    idpMetadataXml: body?.idpMetadataXml ? String(body.idpMetadataXml).trim() || null : null,
    idpMetadataUrl,
    wantAssertionsSigned: body?.wantAssertionsSigned !== undefined ? Boolean(body.wantAssertionsSigned) : true,
    wantMessageSigned: body?.wantMessageSigned !== undefined ? Boolean(body.wantMessageSigned) : false,
    wantEncryptedAssertions: body?.wantEncryptedAssertions !== undefined ? Boolean(body.wantEncryptedAssertions) : false,
    nameIdFormat:
      body?.nameIdFormat
        ? String(body.nameIdFormat)
        : "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress",
    enabled: body?.enabled !== undefined ? Boolean(body.enabled) : true,
    updatedAt: new Date(),
  };

  if (!payload.wantAssertionsSigned && !payload.wantMessageSigned) {
    return NextResponse.json(
      { error: "At least one of wantAssertionsSigned or wantMessageSigned must be enabled." },
      { status: 400 }
    );
  }

  const [existing] = await db.select({ id: samlConfigs.id, signRequests: samlConfigs.signRequests })
    .from(samlConfigs).where(eq(samlConfigs.workspaceId, workspaceId)).limit(1);
  const signRequests = requestedSigning ?? existing?.signRequests ?? false;

  if (payload.enabled) {
    try {
      const idp = await loadSamlIdp(payload);
      if (idp.entityMeta.isWantAuthnRequestsSigned() && !signRequests) {
        return NextResponse.json({ error: samlRequestSigningRequired }, { status: 400 });
      }
    } catch (error) {
      if (!(error instanceof SamlMetadataError)) throw error;
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
  }

  const save = existing
    ? db.update(samlConfigs).set({ ...payload, signRequests: requestedSigning }).where(eq(samlConfigs.id, existing.id))
    : db.insert(samlConfigs).values({ id: uuidv4(), workspaceId, ...payload, signRequests });
  await db.batch([save, bumpWorkspacePolicy(workspaceId)]);

  await touchWorkspaceActivity(workspaceId);

  const rows = await db.select().from(samlConfigs).where(eq(samlConfigs.workspaceId, workspaceId)).limit(1);
  const cfg = rows[0];

  return NextResponse.json({
    config: {
      id: cfg.id,
      workspaceId: cfg.workspaceId,
      name: cfg.name,
      idpEntityId: cfg.idpEntityId,
      idpSsoUrl: cfg.idpSsoUrl,
      idpCert: cfg.idpCert,
      idpMetadataXml: cfg.idpMetadataXml,
      idpMetadataUrl: cfg.idpMetadataUrl,
      signRequests: cfg.signRequests,
      wantAssertionsSigned: cfg.wantAssertionsSigned,
      wantMessageSigned: cfg.wantMessageSigned ?? false,
      wantEncryptedAssertions: cfg.wantEncryptedAssertions ?? false,
      nameIdFormat: cfg.nameIdFormat,
      enabled: cfg.enabled,
    },
  });
}
