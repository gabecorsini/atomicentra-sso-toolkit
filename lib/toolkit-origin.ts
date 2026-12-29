export const toolkitOriginError = "Set AUTH_URL or NEXTAUTH_URL to the HTTPS URL for this deployment.";

export function getToolkitOrigin(): string | null {
  const configured = process.env.AUTH_URL ?? process.env.NEXTAUTH_URL;
  if (!configured) return null;

  try {
    const url = new URL(configured);
    if (url.username || url.password) return null;
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.protocol === "https:" || (url.protocol === "http:" && loopback)) {
      return url.origin;
    }
  } catch {
    return null;
  }
  return null;
}
