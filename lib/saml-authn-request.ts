import { DOMImplementation, XMLSerializer } from "@xmldom/xmldom";
import type { SamlRequestOptions } from "@/lib/request-options";

export function samlAuthnRequest(input: { issuer: string; destination: string; acs: string; options: SamlRequestOptions; nameIdFormat: string }) {
  const protocol = "urn:oasis:names:tc:SAML:2.0:protocol";
  const assertion = "urn:oasis:names:tc:SAML:2.0:assertion";
  const doc = new DOMImplementation().createDocument(protocol, "samlp:AuthnRequest", null);
  const root = doc.documentElement!;
  root.setAttribute("xmlns:saml", assertion);
  const id = `_${crypto.randomUUID()}`;
  for (const [key, value] of Object.entries({ ID: id, Version: "2.0", IssueInstant: new Date().toISOString(), Destination: input.destination, ProtocolBinding: "urn:oasis:names:tc:SAML:2.0:bindings:HTTP-POST", AssertionConsumerServiceURL: input.acs })) root.setAttribute(key, value);
  if (input.options.forceAuthn !== undefined) root.setAttribute("ForceAuthn", String(input.options.forceAuthn));
  if (input.options.isPassive !== undefined) root.setAttribute("IsPassive", String(input.options.isPassive));
  const issuer = doc.createElementNS(assertion, "saml:Issuer");
  issuer.textContent = input.issuer;
  root.appendChild(issuer);
  const policy = doc.createElementNS(protocol, "samlp:NameIDPolicy");
  policy.setAttribute("Format", input.options.nameIdFormat ?? input.nameIdFormat);
  policy.setAttribute("AllowCreate", "true");
  root.appendChild(policy);
  if (input.options.authnContext?.length) {
    const context = doc.createElementNS(protocol, "samlp:RequestedAuthnContext");
    context.setAttribute("Comparison", input.options.comparison ?? "exact");
    for (const value of input.options.authnContext) {
      const ref = doc.createElementNS(assertion, "saml:AuthnContextClassRef");
      ref.textContent = value;
      context.appendChild(ref);
    }
    root.appendChild(context);
  }
  return { id, context: new XMLSerializer().serializeToString(doc) };
}

// HTTP-Redirect signs the encoded query octets, as specified by SAML Bindings 3.4.4.1.
export async function samlRedirect(request: { context: string }, destination: string, signRequest: boolean, privateKey?: string) {
  const { deflateRawSync } = await import("node:zlib");
  const { sign } = await import("node:crypto");
  const url = new URL(destination);
  for (const key of ["SAMLRequest", "SAMLResponse", "SigAlg", "Signature", "RelayState"]) {
    if (url.searchParams.has(key)) throw new Error("IdP endpoint contains reserved SAML request parameters");
  }
  const query = new URLSearchParams({ SAMLRequest: deflateRawSync(Buffer.from(request.context)).toString("base64") });
  if (signRequest) {
    if (!privateKey) throw new Error("SAML request signing key is unavailable");
    query.set("SigAlg", "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256");
    query.set("Signature", sign("RSA-SHA256", Buffer.from(query.toString()), privateKey).toString("base64"));
  }
  url.search += `${url.search ? "&" : "?"}${query}`;
  return url.href;
}
