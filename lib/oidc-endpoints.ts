export type EntraCloud = "commercial" | "government";

export function deriveOidcEndpoints(input: string, cloud: EntraCloud = "commercial") {
  const raw = input.trim();
  if (!raw) throw new Error("Enter a tenant ID or HTTPS issuer URL.");
  let host = cloud === "government" ? "login.microsoftonline.us" : "login.microsoftonline.com";
  let tenant = raw;
  if (raw.includes("://")) {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) {
      throw new Error("Use an HTTPS issuer URL without credentials, query, or fragment.");
    }
    if (!["login.microsoftonline.com", "login.microsoftonline.us"].includes(url.hostname)) {
      return { tenant: "Discovery", issuerUrl: raw, authorizeUrl: "", tokenUrl: "" };
    }
    if (url.port) throw new Error("Use the standard Entra HTTPS endpoint.");
    host = url.hostname;
    const segments = url.pathname.split("/").filter(Boolean);
    if (segments.length > 2 || (segments[1] && segments[1] !== "v2.0")) throw new Error("Use the tenant-specific v2.0 issuer URL.");
    tenant = segments[0] ?? "";
  }
  if (!/^[a-z\d][a-z\d.-]{0,252}$/i.test(tenant)) throw new Error("Enter a valid tenant ID or domain.");
  const base = `https://${host}/${tenant}`;
  return { tenant, issuerUrl: `${base}/v2.0`, authorizeUrl: `${base}/oauth2/v2.0/authorize`, tokenUrl: `${base}/oauth2/v2.0/token` };
}
