import type { DecodedIdToken } from "../decodeIdToken";

const now = Math.floor(Date.now() / 1000);

export const mockDecodedIdToken: DecodedIdToken = {
  header: {
    alg: "RS256",
    typ: "JWT",
    kid: "mock-key-id-1",
  },
  payload: {
    sub: "11111111-2222-3333-4444-555555555555",
    iss: "https://login.microsoftonline.com/contoso.onmicrosoft.com/v2.0",
    aud: ["atomic-entra-dev", "atomic-entra-cli"],
    exp: now + 3600,
    iat: now - 60,
    email: "jane.doe@example.com",
    email_verified: true,
    name: "Jane Doe",
    given_name: "Jane",
    family_name: "Doe",
    groups: ["admin", "users"],
    roles: ["Reader", "Contributor"],
    nonce: "demo-nonce-1234",
    sid: "mock-session-id",
    azp: "atomic-entra-dev",
    extension_department: "Engineering",
    custom_region: "us-east-2",
  },
};
