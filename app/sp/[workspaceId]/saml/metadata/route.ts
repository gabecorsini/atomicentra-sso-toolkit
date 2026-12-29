import { getToolkitOrigin, toolkitOriginError } from "@/lib/toolkit-origin";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { workspaces, samlConfigs } from "@/db/schema";
import { eq } from "drizzle-orm";
import * as samlify from "samlify";
import { initSamlify } from "@/lib/samlify";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ workspaceId: string }> }
) {
  const { workspaceId } = await params;

  const ws = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (!ws.length) {
    return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  }

  const workspace = ws[0];

  // Fetch samlConfig to check wantEncryptedAssertions
  const configs = await db
    .select()
    .from(samlConfigs)
    .where(eq(samlConfigs.workspaceId, workspaceId))
    .limit(1);

  const wantEncryptedAssertions = configs.length > 0
    ? (configs[0].wantEncryptedAssertions ?? false)
    : false;

  const baseUrl = getToolkitOrigin();
  if (!baseUrl) return NextResponse.json({ error: toolkitOriginError }, { status: 503 });

  await initSamlify();

  const sp = samlify.ServiceProvider({
    entityID: `${baseUrl}/sp/${workspaceId}`,
    assertionConsumerService: [
      {
        Binding: samlify.Constants.BindingNamespace.Post,
        Location: `${baseUrl}/sp/${workspaceId}/saml/acs`,
      },
    ],
    authnRequestsSigned: configs[0]?.signRequests ?? false,
    nameIDFormat: [configs[0]?.nameIdFormat ?? "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress"],
    signingCert: workspace.certPem ?? undefined,
    isAssertionEncrypted: wantEncryptedAssertions,
    // When encryption is wanted, advertise the same certificate as the
    // encryption certificate so the IdP emits a KeyDescriptor use="encryption"
    ...(wantEncryptedAssertions ? { encryptCert: workspace.publicKeyPem } : {}),
  });

  const metadata = sp.getMetadata();
  return new NextResponse(metadata, {
    headers: { "Content-Type": "application/xml" },
  });
}
