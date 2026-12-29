import * as samlify from "samlify";
import { DOMParser } from "@xmldom/xmldom";
import { fetchSamlMetadata, publicHttpsUrl } from "@/lib/url-safety";

const metadataNamespace = "urn:oasis:names:tc:SAML:2.0:metadata";

export class SamlMetadataError extends Error {}

export const samlRequestSigningRequired = "The IdP requires signed authentication requests. Trust the workspace signing certificate at the IdP, then enable Sign authentication requests in SAML Setup.";

export async function loadSamlIdp(config: {
  idpMetadataXml?: string | null;
  idpMetadataUrl?: string | null;
  wantEncryptedAssertions?: boolean | null;
}) {
  let metadata = config.idpMetadataXml?.trim();
  if (!metadata && config.idpMetadataUrl) {
    try {
      metadata = (await fetchSamlMetadata(config.idpMetadataUrl)).trim();
    } catch {
      throw new SamlMetadataError("Could not download IdP metadata. Use Entra’s App Federation Metadata Url or download Federation Metadata XML and paste it into the toolkit.");
    }
  }
  if (!metadata) {
    throw new SamlMetadataError("Enter Entra’s App Federation Metadata Url or paste its Federation Metadata XML.");
  }
  if (Buffer.byteLength(metadata, "utf8") > 1024 * 1024) {
    throw new SamlMetadataError("IdP metadata must be smaller than 1 MB.");
  }

  const source = config.idpMetadataXml?.trim() ? "Pasted IdP metadata" : "The IdP metadata URL";
  let document;
  try {
    document = new DOMParser({ onError: () => { throw new Error("Malformed XML"); } })
      .parseFromString(metadata, "application/xml");
  } catch {
    throw new SamlMetadataError(`${source} did not provide valid XML. Use the Federation Metadata XML from the SAML certificates section in Entra.`);
  }
  const root = document.documentElement;
  if (document.doctype || root?.namespaceURI !== metadataNamespace || root.localName !== "EntityDescriptor"
    || !root.getAttribute("entityID")?.trim()
    || !Array.from(root.childNodes).some((node) => node.nodeType === 1 &&
      (node as typeof root).namespaceURI === metadataNamespace && (node as typeof root).localName === "IDPSSODescriptor")) {
    throw new SamlMetadataError(`${source} must provide one SAML identity provider EntityDescriptor. Use the enterprise app’s federation metadata.`);
  }

  let idp: samlify.IdentityProviderInstance;
  try {
    idp = samlify.IdentityProvider({
      metadata,
      isAssertionEncrypted: config.wantEncryptedAssertions ?? false,
    });
  } catch {
    throw new SamlMetadataError(`${source} could not be loaded as SAML IdP metadata. Download a fresh Federation Metadata XML file from the enterprise app.`);
  }
  if (![idp.entityMeta.getX509Certificate("signing")].flat(Infinity)
    .some((cert) => typeof cert === "string" && Boolean(cert.trim()))) {
    throw new SamlMetadataError("IdP metadata does not contain a signing certificate.");
  }
  const loginUrl = idp.entityMeta.getSingleSignOnService("redirect");
  if (typeof loginUrl !== "string" || !loginUrl) {
    throw new SamlMetadataError("IdP metadata does not contain an HTTP-Redirect sign-in endpoint.");
  }
  try {
    publicHttpsUrl(loginUrl);
  } catch {
    throw new SamlMetadataError("The IdP sign-in endpoint must use a public HTTPS URL.");
  }
  return idp;
}
