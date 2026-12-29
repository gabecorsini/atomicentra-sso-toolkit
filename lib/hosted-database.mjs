export function hostedDatabaseCredentials(env = process.env) {
  const url = env.TURSO_DATABASE_URL;
  let parsed;
  try {
    parsed = new URL(url ?? "");
  } catch {
    throw new Error("Set TURSO_DATABASE_URL to the hosted libSQL or HTTPS database URL.");
  }
  if (!["libsql:", "https:"].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error("Use a hosted libSQL or HTTPS database URL without credentials, query, or fragment.");
  }
  if (!env.TURSO_AUTH_TOKEN?.trim()) throw new Error("Set TURSO_AUTH_TOKEN for the hosted database.");
  return { url: parsed.href, authToken: env.TURSO_AUTH_TOKEN, host: parsed.host };
}
