import { z } from "zod";

const oidc = z.object({
  prompt: z.enum(["none", "login", "consent", "select_account"]).optional(),
  max_age: z.number().int().min(0).max(86400).optional(),
  login_hint: z.string().trim().max(256).optional(),
  domain_hint: z.string().trim().max(256).optional(),
  acr_values: z.string().trim().max(512).optional(),
  claims: z.string().max(4096).refine(value => {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        && Object.keys(parsed).every(key => ["id_token", "userinfo"].includes(key));
    } catch { return false; }
  }, "Claims must be a JSON object with id_token or userinfo requests.").optional(),
}).strict();
const saml = z.object({
  forceAuthn: z.boolean().optional(),
  isPassive: z.boolean().optional(),
  nameIdFormat: z.enum([
    "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress",
    "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent",
    "urn:oasis:names:tc:SAML:2.0:nameid-format:transient",
    "urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified",
  ]).optional(),
  authnContext: z.array(z.string().url().max(256)).max(8).optional(),
  comparison: z.enum(["exact", "minimum", "maximum", "better"]).optional(),
}).strict().refine(value => !(value.forceAuthn && value.isPassive), "ForceAuthn and IsPassive cannot both be enabled.");
export type OidcRequestOptions = z.infer<typeof oidc>;
export type SamlRequestOptions = z.infer<typeof saml>;
export function parseRequestOptions(protocol: "saml" | "oidc", value: unknown) {
  return protocol === "oidc" ? oidc.parse(value) : saml.parse(value);
}
export function oidcRequestOptions(value: string) { return oidc.parse(JSON.parse(value)); }
export function samlRequestOptions(value: string) { return saml.parse(JSON.parse(value)); }
