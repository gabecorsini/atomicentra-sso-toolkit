import { custom, Issuer } from "openid-client";
import { publicHttpsOptions, publicHttpsUrl } from "@/lib/url-safety";

type ProviderUrls = { issuerUrl: string; authorizeUrl: string | null; tokenUrl: string | null };

export function approvedOidcTokenUrl(issuerUrl: string, tokenUrl: string): string {
  const issuer = publicHttpsUrl(issuerUrl);
  const token = publicHttpsUrl(tokenUrl);
  if (token.origin !== issuer.origin) throw new Error("Token endpoint must share the approved issuer origin");
  return token.href;
}

export async function discoverOidcProvider(config: ProviderUrls) {
  const expectedIssuer = publicHttpsUrl(config.issuerUrl);
  const discovered = await Issuer.discover.call(SafeIssuer, expectedIssuer.href);
  const metadata = discovered.metadata;
  const expected = config.issuerUrl.replace(/\/\.well-known\/openid-configuration$/, "");
  if (metadata.issuer !== expected) {
    throw new Error("OIDC discovery issuer mismatch. Save the exact issuer from the provider discovery document.");
  }
  publicHttpsUrl(expected);
  const tokenUrl = config.tokenUrl ?? metadata.token_endpoint;
  if (!tokenUrl) throw new Error("OIDC provider is missing a token endpoint");
  metadata.token_endpoint = approvedOidcTokenUrl(config.issuerUrl, tokenUrl);
  if (config.authorizeUrl) metadata.authorization_endpoint = publicHttpsUrl(config.authorizeUrl).href;
  if (!metadata.authorization_endpoint) throw new Error("OIDC provider is missing an authorization endpoint");
  publicHttpsUrl(metadata.authorization_endpoint);

  const issuer = new Issuer(metadata);
  issuer[custom.http_options] = publicHttpsOptions;
  return issuer;
}

class SafeIssuer extends Issuer {
  static [custom.http_options] = publicHttpsOptions;
}

export function restrictOidcClient(client: InstanceType<Issuer["Client"]>) {
  client[custom.http_options] = publicHttpsOptions;
  return client;
}
