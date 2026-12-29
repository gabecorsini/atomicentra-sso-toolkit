export type JwtPart = Record<string, unknown>;

export interface DecodedIdToken {
  header: JwtPart;
  payload: JwtPart;
}

function decodeBase64Url(segment: string): string {
  const normalized = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), "=");
  return Buffer.from(padded, "base64").toString("utf8");
}

function parseJsonObject(raw: string): JwtPart {
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("JWT segment is not a JSON object");
  }
  return parsed as JwtPart;
}

export function decodeIdToken(idToken: string): DecodedIdToken {
  if (!idToken || typeof idToken !== "string") {
    throw new Error("id_token must be a non-empty string");
  }

  const segments = idToken.split(".");
  if (segments.length < 2) {
    throw new Error("Malformed JWT: expected at least header.payload");
  }

  const [headerSegment, payloadSegment] = segments;
  const header = parseJsonObject(decodeBase64Url(headerSegment));
  const payload = parseJsonObject(decodeBase64Url(payloadSegment));

  return { header, payload };
}

export function tryDecodeIdToken(idToken: string | null | undefined): DecodedIdToken | null {
  if (!idToken) return null;
  try {
    return decodeIdToken(idToken);
  } catch {
    return null;
  }
}
