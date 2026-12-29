import { lookup } from "node:dns/promises";
import { Agent, get } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import ipaddr from "ipaddr.js";

const maxResponseBytes = 1024 * 1024;
const requestTimeoutMs = 5_000;

function isPublicAddress(address: string) {
  const ip = ipaddr.process(address);
  if (ip.range() !== "unicast") return false;
  return ip.kind() === "ipv4" || (ip as ipaddr.IPv6).match(ipaddr.IPv6.parse("2000::"), 3);
}

export function publicHttpsUrl(value: string | URL): URL {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.hash) {
    throw new Error("Expected an HTTPS URL without credentials or a fragment");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !isPublicAddress(host)) {
    throw new Error("Destination must use a public address");
  }
  return url;
}

async function publicAddresses(hostname: string) {
  const host = hostname.replace(/^\[|\]$/g, "");
  const addresses = await lookup(host, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new Error("Destination must resolve only to public addresses");
  }
  return addresses;
}

export async function assertSafePublicHttpsUrl(value: string) {
  await publicAddresses(publicHttpsUrl(value).hostname);
}

// Node uses the returned addresses for this very connection while preserving the TLS hostname.
const publicLookup: LookupFunction = (hostname, options, callback) => {
  publicAddresses(hostname).then((addresses) => {
    const eligible = options.family === 4 || options.family === 6
      ? addresses.filter(({ family }) => family === options.family)
      : addresses;
    if (!eligible.length) {
      callback(new Error("No public address for the requested address family"), "", 0);
      return;
    }
    if (options.all) callback(null, eligible);
    else callback(null, eligible[0].address, eligible[0].family);
  }, (error: Error) => callback(error, "", 0));
};

class BoundedHttpsAgent extends Agent {
  createConnection(...args: Parameters<Agent["createConnection"]>) {
    const socket = super.createConnection(...args);
    if (!socket) return socket;
    let bytes = 0;
    // This agent uses one request per socket, so the limit covers the complete response.
    const timeout = setTimeout(() => socket.destroy(new Error("Outbound request timed out")), requestTimeoutMs);
    timeout.unref();
    socket.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > maxResponseBytes) socket.destroy(new Error("Outbound response exceeds its size limit"));
    });
    socket.once("close", () => clearTimeout(timeout));
    return socket;
  }
}

const agent = new BoundedHttpsAgent({ keepAlive: false, maxCachedSessions: 0 });

export function publicHttpsOptions(url: URL) {
  publicHttpsUrl(url);
  return { agent, lookup: publicLookup, timeout: requestTimeoutMs };
}

export async function fetchSamlMetadata(value: string): Promise<string> {
  const url = publicHttpsUrl(value);
  return new Promise((resolve, reject) => {
    const request = get(url, publicHttpsOptions(url), async (response) => {
      if (response.statusCode !== 200) {
        response.destroy();
        reject(new Error("IdP metadata request failed"));
        return;
      }
      try {
        const chunks: Buffer[] = [];
        for await (const chunk of response) chunks.push(chunk);
        resolve(Buffer.concat(chunks).toString("utf8"));
      } catch (error) {
        reject(error);
      }
    });
    request.once("error", reject);
  });
}
