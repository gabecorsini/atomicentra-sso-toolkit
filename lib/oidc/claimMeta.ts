export interface ClaimMeta {
  label: string;
  description: string;
}

export const claimMeta: Record<string, ClaimMeta> = {
  sub: { label: "Subject", description: "Unique identifier for the user" },
  iss: { label: "Issuer", description: "URL of the identity provider" },
  aud: { label: "Audience", description: "Intended recipient(s) of the token" },
  exp: { label: "Expiration Time", description: "When the token stops being valid" },
  iat: { label: "Issued At", description: "When the token was issued" },
  nbf: { label: "Not Before", description: "Earliest time the token is valid" },
  email: { label: "Email", description: "User's email address" },
  email_verified: { label: "Email Verified", description: "Whether the email has been verified" },
  name: { label: "Full Name", description: "User's display name" },
  given_name: { label: "First Name", description: "User's given name" },
  family_name: { label: "Last Name", description: "User's last name" },
  picture: { label: "Profile Picture", description: "URL of the user's avatar" },
  groups: { label: "Groups", description: "Group memberships" },
  roles: { label: "Roles", description: "Role assignments" },
  nonce: { label: "Nonce", description: "Anti-replay value from the auth request" },
  at_hash: { label: "Access Token Hash", description: "Hash of the access token" },
  c_hash: { label: "Code Hash", description: "Hash of the authorization code" },
  sid: { label: "Session ID", description: "Provider session identifier" },
  azp: { label: "Authorized Party", description: "Client that the token was issued to" },
};

export const standardClaimOrder = [
  "sub",
  "iss",
  "aud",
  "exp",
  "iat",
  "nbf",
  "email",
  "email_verified",
  "name",
  "given_name",
  "family_name",
  "picture",
  "groups",
  "roles",
  "nonce",
  "at_hash",
  "c_hash",
  "sid",
  "azp",
] as const;
