import { sqliteTable, text, integer, blob, primaryKey, uniqueIndex, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

// NextAuth required tables
export const users = sqliteTable("users", {
  id: text("id").primaryKey().$defaultFn(() => crypto.randomUUID()),
  name: text("name"),
  email: text("email").unique(),
  emailVerified: integer("email_verified", { mode: "timestamp_ms" }),
  image: text("image"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
});

export const accounts = sqliteTable(
  "accounts",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    refresh_token: text("refresh_token"),
    access_token: text("access_token"),
    expires_at: integer("expires_at"),
    token_type: text("token_type"),
    scope: text("scope"),
    id_token: text("id_token"),
    session_state: text("session_state"),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.provider, table.providerAccountId] }),
  })
);

export const sessions = sqliteTable("sessions", {
  sessionToken: text("session_token").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expires: integer("expires", { mode: "timestamp_ms" }).notNull(),
});

export const verificationTokens = sqliteTable(
  "verification_tokens",
  {
    identifier: text("identifier").notNull(),
    token: text("token").notNull(),
    expires: integer("expires", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.identifier, table.token] }),
  })
);

// Application tables
export const workspaces = sqliteTable("workspaces", {
  id: text("id").primaryKey(), // UUID
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  // RSA keypair — public key as PEM, private key AES-256-GCM encrypted (iv:authTag:ciphertext hex)
  publicKeyPem: text("public_key_pem").notNull(),
  privateKeyEncrypted: text("private_key_encrypted").notNull(),
  // Self-signed X.509 cert PEM — used for token encryption cert download
  certPem: text("cert_pem"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
  // Stale workspace cleanup: updated on meaningful activity
  lastActiveAt: integer("last_active_at", { mode: "timestamp_ms" }),
  // Set when the 30-day warning email is sent; cleared on activity
  warningEmailSentAt: integer("warning_email_sent_at", { mode: "timestamp_ms" }),
});

export const samlConfigs = sqliteTable("saml_configs", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull().default("Default"),
  // IdP metadata XML or URL
  idpMetadataXml: text("idp_metadata_xml"),
  idpMetadataUrl: text("idp_metadata_url"),
  idpEntityId: text("idp_entity_id"),
  idpSsoUrl: text("idp_sso_url"),
  idpCert: text("idp_cert"),
  activeProfileId: text("active_profile_id"),
  requestOptionsJson: text("request_options_json").notNull().default("{}"),
  // SP settings
  signRequests: integer("sign_requests", { mode: "boolean" }).notNull().default(true),
  wantAssertionsSigned: integer("want_assertions_signed", { mode: "boolean" }).notNull().default(true),
  wantMessageSigned: integer("want_message_signed", { mode: "boolean" }).default(false),
  wantEncryptedAssertions: integer("want_encrypted_assertions", { mode: "boolean" }).notNull().default(false),
  nameIdFormat: text("name_id_format").notNull().default("urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress"),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
});

// Tracks SP-initiated AuthnRequest IDs for replay protection (InResponseTo)
export const samlRequestStates = sqliteTable("saml_request_states", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  attemptId: text("attempt_id"),
  policyRevision: text("policy_revision"),
  requestId: text("request_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
  consumedAt: integer("consumed_at", { mode: "timestamp_ms" }),
});

export const oidcConfigs = sqliteTable("oidc_configs", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  name: text("name").notNull().default("Default"),
  issuerUrl: text("issuer_url").notNull(),
  authorizeUrl: text("authorize_url"),
  tokenUrl: text("token_url"),
  clientId: text("client_id").notNull(),
  activeProfileId: text("active_profile_id"),
  requestOptionsJson: text("request_options_json").notNull().default("{}"),
  // AES-256-GCM encrypted: iv:authTag:ciphertext (all hex)
  clientSecretEncrypted: text("client_secret_encrypted"),
  scopes: text("scopes").notNull().default("openid profile email"),
  responseType: text("response_type").notNull().default("code"),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
});

// Claim assertion rules — run against token claims after auth
export const claimRules = sqliteTable("claim_rules", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  // "saml" | "oidc" | "both"
  protocol: text("protocol").notNull().default("both"),
  claimName: text("claim_name").notNull(), // e.g. "email", "groups", "roles"
  // "equals" | "contains" | "startsWith" | "regex" | "exists"
  operator: text("operator").notNull(),
  expectedValue: text("expected_value"),
  required: integer("required", { mode: "boolean" }).notNull().default(false),
  description: text("description"),
  order: integer("order").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
});

// Every SAML/OIDC auth attempt
export const authAttempts = sqliteTable("auth_attempts", {
  id: text("id").primaryKey(),
  workspaceId: text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  protocol: text("protocol").notNull(), // "saml" | "oidc"
  configId: text("config_id"), // saml_config.id or oidc_config.id
  sourceIp: text("source_ip"),
  diagnosticsJson: text("diagnostics_json"),
  configSnapshotJson: text("config_snapshot_json"),
  requestOptionsJson: text("request_options_json"),
  validationStatus: text("validation_status").notNull().default("legacy"),
  flow: text("flow").notNull().default("test"),
  detailsSaved: integer("details_saved", { mode: "boolean" }).notNull().default(false),
  // Raw base64 SAMLResponse POST body from a verified diagnostic test.
  rawSamlResponse: text("raw_saml_response"),
  // JSON string of raw claims extracted from the assertion/token
  claimsJson: text("claims_json").notNull().default("{}"),
  // JSON string: [{ruleId, claimName, operator, expected, actual, pass}]
  rulesResultsJson: text("rules_results_json").notNull().default("[]"),
  // JSON string with SAML assertion metadata (nameID, conditions, audience, AuthnStatement fields)
  // Populated from the signature-verified assertion, including encrypted assertions
  samlMetaJson: text("saml_meta_json"),
  overallPass: integer("overall_pass", { mode: "boolean" }).notNull().default(false),
  errorMessage: text("error_message"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
});

export const workspaceSignIn = sqliteTable("workspace_sign_in", {
  workspaceId: text("workspace_id").primaryKey().notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  domain: text("domain").unique(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(false),
  enforceClaims: integer("enforce_claims", { mode: "boolean" }).notNull().default(true),
  adminRole: text("admin_role").notNull().default("Admin"),
  revision: text("revision").notNull().default("initial"),
});

export const workspaceMembers = sqliteTable("workspace_members", {
  id: text("id").primaryKey().notNull(),
  workspaceId: text("workspace_id").notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  protocol: text("protocol", { enum: ["oidc", "saml"] }).notNull(),
  issuer: text("issuer").notNull(),
  subject: text("subject").notNull(),
  displayName: text("display_name").notNull(),
  username: text("username").notNull(),
  ownerAssigned: integer("owner_assigned", { mode: "boolean" }).notNull().default(false),
  adminAssigned: integer("admin_assigned", { mode: "boolean" }).notNull().default(false),
}, (table) => ({
  identity: uniqueIndex("workspace_member_identity").on(
    table.workspaceId, table.protocol, table.issuer, table.subject
  ),
}));

export const workspaceLogins = sqliteTable("workspace_logins", {
  tokenHash: text("token_hash").primaryKey().notNull(),
  workspaceId: text("workspace_id").notNull()
    .references(() => workspaceSignIn.workspaceId, { onDelete: "cascade" }),
  memberId: text("member_id").references(() => workspaceMembers.id, { onDelete: "cascade" }),
  protocol: text("protocol", { enum: ["oidc", "saml"] }).notNull(),
  claimsJson: text("claims_json").notNull(),
  rulesJson: text("rules_json").notNull(),
  overallPass: integer("overall_pass", { mode: "boolean" }).notNull(),
  rolesJson: text("roles_json").notNull(),
  policyRevision: text("policy_revision").notNull().default(""),
  expires: integer("expires", { mode: "timestamp_ms" }).notNull(),
}, (table) => ({
  expiry: index("workspace_login_expiry").on(table.expires),
}));

export const configProfiles = sqliteTable("config_profiles", {
  id: text("id").primaryKey().notNull(),
  workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
  protocol: text("protocol", { enum: ["oidc", "saml"] }).notNull(),
  name: text("name").notNull(),
  settingsJson: text("settings_json").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().default(sql`(unixepoch() * 1000)`),
});
