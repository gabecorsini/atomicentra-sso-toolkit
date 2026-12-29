import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

const ALG = "aes-256-gcm";
const KEY_ENV = "OIDC_SECRET_KEY";
const SP_KEY_ENV = "SP_PRIVATE_KEY_ENC_KEY";

function getKey(): Buffer {
  const raw = process.env[KEY_ENV];
  if (!raw) throw new Error(`${KEY_ENV} env var is not set`);
  const buf = Buffer.from(raw, "hex");
  if (buf.length !== 32) throw new Error(`${KEY_ENV} must be 32 bytes (64 hex chars)`);
  return buf;
}

/** Returns "iv:authTag:ciphertext" (all hex) */
export function encryptSecret(plaintext: string): string {
  const key = getKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALG, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [iv.toString("hex"), authTag.toString("hex"), encrypted.toString("hex")].join(":");
}

/** Decrypts "iv:authTag:ciphertext" produced by encryptSecret */
export function decryptSecret(encoded: string): string {
  const [ivHex, authTagHex, dataHex] = encoded.split(":");
  if (!ivHex || !authTagHex || !dataHex) throw new Error("Invalid encrypted secret format");
  const key = getKey();
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");
  const data = Buffer.from(dataHex, "hex");
  const decipher = createDecipheriv(ALG, key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

function getSpKey(): Buffer {
  const raw = process.env[SP_KEY_ENV];
  if (!raw) throw new Error(`${SP_KEY_ENV} env var is not set`);
  const buf = Buffer.from(raw, "hex");
  if (buf.length !== 32) throw new Error(`${SP_KEY_ENV} must be 32 bytes (64 hex chars)`);
  return buf;
}

/** Encrypts an RSA private key PEM using SP_PRIVATE_KEY_ENC_KEY. Returns "iv:authTag:ciphertext" */
export function encryptPrivateKey(plaintext: string): string {
  const key = getSpKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALG, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [iv.toString("hex"), authTag.toString("hex"), encrypted.toString("hex")].join(":");
}

/** Decrypts an RSA private key encrypted by encryptPrivateKey */
export function decryptPrivateKey(encoded: string): string {
  const [ivHex, authTagHex, dataHex] = encoded.split(":");
  if (!ivHex || !authTagHex || !dataHex) throw new Error("Invalid encrypted private key format");
  const key = getSpKey();
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");
  const data = Buffer.from(dataHex, "hex");
  const decipher = createDecipheriv(ALG, key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}
