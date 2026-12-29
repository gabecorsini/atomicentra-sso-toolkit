import { NextRequest, NextResponse } from "next/server";
import { workspaceAdminAuth } from "@/lib/workspace-admin";
import { db } from "@/db";
import { workspaces } from "@/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest) {
  const session = await workspaceAdminAuth();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const workspaceId = (session.user as any).workspaceId as string | undefined;
  if (!workspaceId) return NextResponse.json({ error: "No workspace" }, { status: 400 });

  try {
    const rows = await db
      .select({ id: workspaces.id, certPem: workspaces.certPem, publicKeyPem: workspaces.publicKeyPem })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);

    if (!rows.length) return NextResponse.json({ error: "Workspace not found" }, { status: 404 });

    const { certPem, publicKeyPem } = rows[0];

    // Prefer the full X.509 cert PEM; fall back to bare public key PEM for legacy rows
    // (legacy rows will produce an SPKI DER, not a real cert — users should rotate to fix)
    const pemToExport = certPem ?? publicKeyPem;
    if (!pemToExport) {
      return NextResponse.json({ error: "No encryption certificate available" }, { status: 500 });
    }

    // Convert PEM → DER: strip header/footer/newlines, then base64-decode
    const base64Body = pemToExport
      .replace(/-----BEGIN [^-]+-----/, "")
      .replace(/-----END [^-]+-----/, "")
      .replace(/\s+/g, "");
    const derBuffer = Buffer.from(base64Body, "base64");

    return new Response(derBuffer, {
      status: 200,
      headers: {
        "Content-Type": "application/x-x509-ca-cert",
        "Content-Disposition": 'attachment; filename="sso-toolkit-encryption.cer"',
      },
    });
  } catch (error) {
    console.error("[encryption-cert] GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
