import assert from "node:assert/strict";
import { decodeBase64Utf8 } from "../lib/browser-decode";

function encodeUtf8Base64(value: string, urlSafe = false): string {
  const encoded = Buffer.from(value, "utf8").toString("base64");
  if (!urlSafe) return encoded;
  return encoded.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

const jwtPayload = JSON.stringify({ sub: "user", name: "José", email: "josé@example.test" });
const jwtDecoded = JSON.parse(decodeBase64Utf8(encodeUtf8Base64(jwtPayload, true))) as { name: string; email: string };
assert.equal(jwtDecoded.name, "José");
assert.equal(jwtDecoded.email, "josé@example.test");

const saml = `<?xml version="1.0"?><samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion"><saml:Assertion><saml:Subject><saml:NameID>josé@example.test</saml:NameID></saml:Subject></saml:Assertion></samlp:Response>`;
const samlBase64 = encodeUtf8Base64(saml);
assert.equal(decodeBase64Utf8(samlBase64), saml);
assert.equal(decodeBase64Utf8(samlBase64.replace(/(.{24})/g, "$1\n")), saml);

assert.throws(() => decodeBase64Utf8("%%%"));

console.log("Browser decoder UTF-8 base64 and base64url handling passed.");
