import { NextRequest, NextResponse } from "next/server";
import { workspaceAdminAuth } from "@/lib/workspace-admin";
import { db } from "@/db";
import { workspaces } from "@/db/schema";
import { eq } from "drizzle-orm";
import { generateRsaKeyPair } from "@/lib/rsa";
import { bumpWorkspacePolicy } from "@/lib/workspace-sso";
import { encryptPrivateKey } from "@/lib/crypto";
import { checkRateLimit } from "@/lib/ratelimit";
import { enforceSameOrigin } from "@/lib/csrf";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const session = await workspaceAdminAuth({ ownerOnly: true });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const workspaceId = (session.user as any).workspaceId as string | undefined;
  if (!workspaceId) {
    return NextResponse.json({ error: "No workspace associated with this account" }, { status: 400 });
  }

  const csrfError = enforceSameOrigin(req);
  if (csrfError) return csrfError;

  const rl = await checkRateLimit(req, workspaceId);
  if (!rl.allowed) {
    return NextResponse.json({ error: rl.reason ?? "Too many requests" }, { status: 429 });
  }

  const ws = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);

  if (!ws.length) {
    return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  }

  // Generate new keypair (with self-signed X.509 cert) and encrypt the private key atomically
  const { publicKey, privateKey, certPem } = await generateRsaKeyPair();
  const privateKeyEncrypted = encryptPrivateKey(privateKey);

  await db.batch([db.update(workspaces)
    .set({
      publicKeyPem: publicKey,
      privateKeyEncrypted,
      certPem,
    })
    .where(eq(workspaces.id, workspaceId)), bumpWorkspacePolicy(workspaceId)]);

  // Return only the public key — never expose the private key in API responses
  return NextResponse.json({
    message: "Certificate rotated successfully",
    publicKeyPem: publicKey,
  });
}
