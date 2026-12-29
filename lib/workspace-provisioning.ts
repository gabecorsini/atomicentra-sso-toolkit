import { db } from "@/db";
import { workspaces } from "@/db/schema";
import { encryptPrivateKey } from "@/lib/crypto";
import { generateRsaKeyPair } from "@/lib/rsa";
import { eq } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";

type WorkspaceOwner = {
  id: string;
  email?: string | null;
  name?: string | null;
};

export async function ensureOwnedWorkspace(user: WorkspaceOwner) {
  const [existing] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.userId, user.id))
    .limit(1);
  if (existing) return existing;

  const { publicKey, privateKey, certPem } = await generateRsaKeyPair();
  const privateKeyEncrypted = encryptPrivateKey(privateKey);
  const workspaceId = uuidv4();
  const slug = user.email
    ? user.email.split("@")[0].toLowerCase().replace(/[^a-z0-9]/g, "-")
    : "workspace";

  // The write batch serializes the ownership check and all three inserts.
  // A concurrent caller skips the inserts if another request created the workspace.
  await db.$client.batch([
    {
      sql: `INSERT INTO workspaces (
        id, user_id, name, slug, public_key_pem, private_key_encrypted, cert_pem, last_active_at
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM workspaces WHERE user_id = ?)`,
      args: [
        workspaceId,
        user.id,
        `${user.name ?? user.email ?? "My"}'s Workspace`,
        `${slug}-${workspaceId.slice(0, 6)}`,
        publicKey,
        privateKeyEncrypted,
        certPem,
        Date.now(),
        user.id,
      ],
    },
    {
      sql: `INSERT INTO saml_configs (id, workspace_id, enabled, sign_requests)
      SELECT ?, id, 0, 0 FROM workspaces WHERE id = ?`,
      args: [uuidv4(), workspaceId],
    },
    {
      sql: `INSERT INTO oidc_configs (id, workspace_id, issuer_url, client_id, enabled)
      SELECT ?, id, ?, '', 0 FROM workspaces WHERE id = ?`,
      args: [uuidv4(), "https://login.microsoftonline.com/common/v2.0", workspaceId],
    },
  ], "write");

  const [workspace] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.userId, user.id))
    .limit(1);
  if (!workspace) throw new Error("Workspace disappeared during provisioning");
  return workspace;
}
