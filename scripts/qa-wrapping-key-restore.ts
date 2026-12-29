import assert from "node:assert/strict";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createClient } from "@libsql/client";
import { encryptSecret, encryptPrivateKey, decryptSecret, decryptPrivateKey } from "@/lib/crypto";

type Purpose = "oidc" | "saml";

// Prototype only. Runtime readers still use the existing legacy envelope.
function aad(purpose: Purpose, kid: string) {
  return Buffer.from(`atomic-entra:wrap:v1:${purpose}:${kid}`);
}

function wrap(value: string, purpose: Purpose, kid: string, key: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad(purpose, kid));
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return ["v1", kid, iv.toString("hex"), cipher.getAuthTag().toString("hex"), body.toString("hex")].join(":");
}

function unwrap(encoded: string, purpose: Purpose, keys: Record<string, Buffer>) {
  if (!encoded.startsWith("v1:")) return purpose === "oidc" ? decryptSecret(encoded) : decryptPrivateKey(encoded);
  const [version, kid, iv, tag, data, extra] = encoded.split(":");
  if (version !== "v1" || !/^[a-z0-9_-]{1,64}$/.test(kid) || extra !== undefined
      || !/^[a-f0-9]{24}$/.test(iv) || !/^[a-f0-9]{32}$/.test(tag) || !/^(?:[a-f0-9]{2})+$/.test(data)) {
    throw new Error("Invalid wrapping envelope");
  }
  const key = Object.hasOwn(keys, kid) ? keys[kid] : undefined;
  if (!key) throw new Error("Missing wrapping key");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "hex"));
  decipher.setAAD(aad(purpose, kid));
  decipher.setAuthTag(Buffer.from(tag, "hex"));
  try {
    return Buffer.concat([decipher.update(Buffer.from(data, "hex")), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("Wrapping envelope authentication failed");
  }
}

async function main() {
  const root = await mkdtemp(join(tmpdir(), "atomic-key-rehearsal-"));
  const original = join(root, "original.db");
  const backup = join(root, "backup.db");
  const restored = join(root, "restored.db");
  const purposeKeys = { oidc: randomBytes(32), saml: randomBytes(32) };
  const fixtures = [
    { id: "oidc_config", purpose: "oidc", value: "synthetic-client-secret" },
    { id: "saved_oidc_profile", purpose: "oidc", value: "synthetic-profile-secret" },
    { id: "workspace", purpose: "saml", value: "synthetic-signing-key" },
  ] as const;
  try {
    process.env.OIDC_SECRET_KEY = randomBytes(32).toString("hex");
    process.env.SP_PRIVATE_KEY_ENC_KEY = randomBytes(32).toString("hex");
    const source = createClient({ url: `file:${original}` });
    try {
      await source.execute("CREATE TABLE fixture (id TEXT PRIMARY KEY, purpose TEXT NOT NULL, envelope TEXT NOT NULL)");
      for (const row of fixtures) {
        const envelope = row.purpose === "oidc" ? encryptSecret(row.value) : encryptPrivateKey(row.value);
        await source.execute({ sql: "INSERT INTO fixture VALUES (?, ?, ?)", args: [row.id, row.purpose, envelope] });
      }
    } finally {
      source.close();
    }
    await copyFile(original, backup);
    await copyFile(backup, restored);

    async function rewrap(file: string, limit: number) {
      const client = createClient({ url: `file:${file}` });
      try {
        const rows = await client.execute({
          sql: "SELECT id, purpose, envelope FROM fixture WHERE envelope NOT LIKE 'v1:next:%' ORDER BY id LIMIT ?",
          args: [limit],
        });
        let changed = 0;
        for (const row of rows.rows) {
          const purpose = row.purpose as Purpose;
          const value = unwrap(String(row.envelope), purpose, {});
          const result = await client.execute({
            sql: "UPDATE fixture SET envelope = ? WHERE id = ? AND envelope = ?",
            args: [wrap(value, purpose, "next", purposeKeys[purpose]), row.id, row.envelope],
          });
          changed += result.rowsAffected;
        }
        return changed;
      } finally {
        client.close();
      }
    }

    async function verify(file: string, expectedVersioned: number) {
      const client = createClient({ url: `file:${file}` });
      try {
        const rows = await client.execute("SELECT * FROM fixture ORDER BY id");
        assert.equal(rows.rows.length, fixtures.length);
        assert.equal(rows.rows.filter(row => String(row.envelope).startsWith("v1:")).length, expectedVersioned);
        for (const row of rows.rows) {
          const fixture = fixtures.find(item => item.id === row.id)!;
          const envelope = String(row.envelope);
          assert.equal(unwrap(envelope, fixture.purpose, { next: purposeKeys[fixture.purpose] }), fixture.value);
          if (envelope.startsWith("v1:")) {
            assert.throws(() => unwrap(envelope, fixture.purpose, {}), /Missing wrapping key/);
            assert.throws(() => unwrap(envelope, fixture.purpose, { next: randomBytes(32) }), /authentication failed/);
            const tampered = envelope.slice(0, -1) + (envelope.endsWith("0") ? "1" : "0");
            assert.throws(() => unwrap(tampered, fixture.purpose, { next: purposeKeys[fixture.purpose] }), /authentication failed/);
          }
        }
      } finally {
        client.close();
      }
    }

    await verify(restored, 0);
    assert.equal(await rewrap(restored, 1), 1);
    await verify(restored, 1);
    assert.equal(await rewrap(restored, 10), 2);
    assert.equal(await rewrap(restored, 10), 0);
    await verify(restored, 3);
    await copyFile(backup, restored);
    await verify(restored, 0);
    const legacy = encryptSecret("synthetic");
    delete process.env.OIDC_SECRET_KEY;
    assert.throws(() => decryptSecret(legacy), /OIDC_SECRET_KEY env var is not set/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
  console.log("Wrapping key rehearsal passed: restore, mixed reads, interruption, resume, rollback, and rejected corrupt envelopes.");
}

main().catch(error => { console.error(error); process.exitCode = 1; });
