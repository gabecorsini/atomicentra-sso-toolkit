export const volatileClaimKeys = ["iat", "exp", "nbf", "auth_time", "nonce", "jti", "sid", "uti", "aio"];

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, val]) => `${JSON.stringify(key)}:${canonical(val)}`).join(",")}}`;
  return JSON.stringify(value) ?? "undefined";
}

export function compareRecords(before: Record<string, unknown>, after: Record<string, unknown>, omit: string[] = []) {
  return Array.from(new Set([...Object.keys(before), ...Object.keys(after)]))
    .filter(key => !omit.includes(key) && canonical(before[key]) !== canonical(after[key]))
    .map(key => ({ key, kind: !(key in before) ? "added" : !(key in after) ? "removed" : "changed", before: before[key], after: after[key] }));
}
