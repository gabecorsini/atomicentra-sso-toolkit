import { generateKeyPairSync } from "crypto";
import * as forge from "node-forge";

export async function generateRsaKeyPair(): Promise<{
  publicKey: string;
  privateKey: string;
  certPem: string;
}> {
  // Generate the raw RSA keypair (Node crypto — fast, FIPS-compatible)
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });

  // Wrap in a self-signed X.509 cert using node-forge
  const forgePrivateKey = forge.pki.privateKeyFromPem(privateKey);
  const forgePublicKey = forge.pki.publicKeyFromPem(publicKey);

  const cert = forge.pki.createCertificate();
  cert.publicKey = forgePublicKey;
  cert.serialNumber = forge.util.bytesToHex(forge.random.getBytesSync(16));

  const now = new Date();
  const fiveYearsFromNow = new Date(now);
  fiveYearsFromNow.setFullYear(fiveYearsFromNow.getFullYear() + 5);
  cert.validity.notBefore = now;
  cert.validity.notAfter = fiveYearsFromNow;

  const attrs = [
    { name: "commonName", value: "SSO Toolkit Encryption" },
    { name: "organizationName", value: "Atomic Entra" },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs); // self-signed: issuer === subject

  cert.setExtensions([
    {
      name: "keyUsage",
      critical: true,
      keyCertSign: false,
      digitalSignature: true,
      keyEncipherment: true,
      dataEncipherment: true,
    },
    { name: "subjectKeyIdentifier" },
  ]);

  cert.sign(forgePrivateKey, forge.md.sha256.create());

  const certPem = forge.pki.certificateToPem(cert);

  return { publicKey, privateKey, certPem };
}
