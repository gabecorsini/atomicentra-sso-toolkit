import { RE2JS } from "re2js";

export type ClaimOperator = "equals" | "contains" | "startsWith" | "regex" | "exists";

export const SAML_CLAIM_ALIASES: Record<string, string[]> = {
  "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress": ["email", "emailaddress"],
  "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/givenname": ["givenname", "firstname", "given_name"],
  "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/surname": ["surname", "lastname", "family_name"],
  "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name": ["name", "upn"],
  "http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier": ["nameid", "nameidentifier"],
  "http://schemas.microsoft.com/identity/claims/displayname": ["displayname", "display_name"],
  "http://schemas.microsoft.com/identity/claims/tenantid": ["tenantid", "tid"],
  "http://schemas.microsoft.com/identity/claims/objectidentifier": ["objectidentifier", "oid"],
  "http://schemas.microsoft.com/identity/claims/identityprovider": ["identityprovider", "idp"],
  "http://schemas.microsoft.com/claims/authnmethodsreferences": ["authnmethodsreferences", "amr"],
};

function getFallbackAlias(claimKey: string): string | null {
  const segments = claimKey.split(/[\/#:]/).filter(Boolean);
  const last = segments.at(-1)?.trim().toLowerCase();
  return last ? last : null;
}

/**
 * Preserve the original SAML attribute map while adding convenient aliases
 * for common claim URIs and a last-segment fallback key.
 */
export function normalizeSamlAttributes(attrs: Record<string, unknown>): Record<string, unknown> {
  const normalized: Record<string, unknown> = Object.assign(Object.create(null), attrs);

  for (const [uri, value] of Object.entries(attrs)) {
    const aliases = Object.hasOwn(SAML_CLAIM_ALIASES, uri) ? SAML_CLAIM_ALIASES[uri] : [];
    for (const alias of aliases) {
      if (!(alias in normalized)) {
        normalized[alias] = value;
      }
    }

    const fallbackAlias = getFallbackAlias(uri);
    if (fallbackAlias && !(fallbackAlias in normalized)) {
      normalized[fallbackAlias] = value;
    }
  }

  return normalized;
}

export interface ClaimRule {
  id: string;
  claimName: string;
  operator: ClaimOperator;
  expectedValue?: string | null;
  required: boolean;
  description?: string | null;
}

export interface RuleResult {
  ruleId: string;
  claimName: string;
  operator: ClaimOperator;
  expectedValue?: string | null;
  actualValue: unknown;
  pass: boolean;
  reason?: string;
}

export interface AssertionResult {
  overallPass: boolean;
  results: RuleResult[];
}

export function validClaimExpectation(operator: string, expected: string | null | undefined) {
  if (operator === "exists") return true;
  if (!expected?.trim()) return false;
  if (operator !== "regex") return true;
  if (expected.length > 256) return false;
  try {
    RE2JS.compile(expected);
    return true;
  } catch {
    return false;
  }
}

function testOperator(
  operator: ClaimOperator,
  actual: unknown,
  expected?: string | null
): { pass: boolean; reason?: string } {
  if (actual === undefined || actual === null || actual === "" || (Array.isArray(actual) && !actual.length)) {
    return { pass: false, reason: "claim does not exist or is empty" };
  }
  if (operator === "exists") return { pass: true };
  if (!validClaimExpectation(operator, expected)) return { pass: false, reason: "invalid expected value" };
  const strActual = String(actual);
  switch (operator) {
    case "equals":
      return { pass: strActual === expected, reason: strActual !== expected ? `expected "${expected}", got "${strActual}"` : undefined };
    case "contains":
      return { pass: strActual.includes(expected ?? ""), reason: !strActual.includes(expected ?? "") ? `"${strActual}" does not contain "${expected}"` : undefined };
    case "startsWith":
      return { pass: strActual.startsWith(expected ?? ""), reason: !strActual.startsWith(expected ?? "") ? `"${strActual}" does not start with "${expected}"` : undefined };
    case "regex": {
      const match = RE2JS.compile(expected!).matcher(strActual).find();
      return { pass: match, reason: !match ? `"${strActual}" did not match /${expected}/` : undefined };
    }
    default:
      return { pass: false, reason: `unknown operator: ${operator}` };
  }
}

export function runAssertions(claims: Record<string, unknown>, rules: ClaimRule[]): AssertionResult {
  const results: RuleResult[] = rules.map((rule) => {
    const actual = Object.hasOwn(claims, rule.claimName) ? claims[rule.claimName] : undefined;
    const { pass, reason } = testOperator(rule.operator, actual, rule.expectedValue);
    return { ruleId: rule.id, claimName: rule.claimName, operator: rule.operator, expectedValue: rule.expectedValue, actualValue: actual, pass, reason };
  });
  const overallPass = results.every((r) => {
    const rule = rules.find((rl) => rl.id === r.ruleId)!;
    return !rule.required || r.pass;
  });
  return { overallPass, results };
}
