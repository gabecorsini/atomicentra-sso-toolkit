import * as samlify from "samlify";
import { DOMParser, XMLSerializer, type Element } from "@xmldom/xmldom";
import { SignedXml } from "xml-crypto";
import { firstString, stringRoles } from "@/lib/workspace-sso";

export function assertSamlConditionsTimeWindow(
  conditions: { notBefore?: string; notOnOrAfter?: string },
  now: number,
) {
  const start = conditions.notBefore === undefined ? -Infinity : Date.parse(conditions.notBefore);
  const end = conditions.notOnOrAfter === undefined ? Infinity : Date.parse(conditions.notOnOrAfter);

  // The start is inclusive and the end is exclusive. Invalid dates fail closed.
  if (!(start <= now && now < end)) {
    throw new Error("Invalid SAML assertion time window");
  }
}

const protocolNamespace = "urn:oasis:names:tc:SAML:2.0:protocol";
const assertionNamespace = "urn:oasis:names:tc:SAML:2.0:assertion";
const signatureNamespace = "http://www.w3.org/2000/09/xmldsig#";
const serializer = new XMLSerializer();

function parseRoot(xml: string, namespace: string, name: string) {
  const document = new DOMParser({ onError: () => { throw new Error("Invalid SAML XML"); } })
    .parseFromString(xml, "application/xml");
  const root = document.documentElement;
  if (document.doctype || root?.namespaceURI !== namespace || root.localName !== name) {
    throw new Error(`Expected SAML ${name} element`);
  }
  return root;
}

function directChildren(parent: Element, namespace: string, name: string) {
  return Array.from(parent.childNodes).filter((node): node is Element => {
    const element = node as Element;
    return element.nodeType === 1 && element.namespaceURI === namespace && element.localName === name;
  });
}

function directChild(parent: Element, namespace: string, name: string) {
  const matches = directChildren(parent, namespace, name);
  if (matches.length !== 1) throw new Error(`Expected one ${name} in SAML ${parent.localName}`);
  return matches[0];
}

function optionalDirectChild(parent: Element, namespace: string, name: string) {
  const matches = directChildren(parent, namespace, name);
  if (matches.length > 1) throw new Error(`Expected at most one ${name} in SAML ${parent.localName}`);
  return matches[0] ?? null;
}

function attributeValue(element: Element, name: string) {
  const value = element.getAttribute(name)?.trim();
  return value ? value : null;
}

function elementText(element: Element) {
  const value = element.textContent?.trim();
  return value ? value : null;
}

export type SamlAuthnStatement = {
  authnInstant: string | null;
  sessionIndex: string | null;
  sessionNotOnOrAfter: string | null;
  authnContextClassRef: string | null;
};

export type SamlAssertionTimes = {
  assertionIssueInstant: string | null;
  conditionsNotOnOrAfter: string | null;
  subjectNotOnOrAfter: string | null;
};

const emptyAuthnStatement: SamlAuthnStatement = {
  authnInstant: null,
  sessionIndex: null,
  sessionNotOnOrAfter: null,
  authnContextClassRef: null,
};

const bearerConfirmation = "urn:oasis:names:tc:SAML:2.0:cm:bearer";

/** Read AuthnStatement fields from a signature-verified assertion only. */
export function extractSamlAuthnStatement(assertionXml: string): SamlAuthnStatement {
  const assertion = parseRoot(assertionXml, assertionNamespace, "Assertion");
  const statement = optionalDirectChild(assertion, assertionNamespace, "AuthnStatement");
  if (!statement) return { ...emptyAuthnStatement };

  const context = optionalDirectChild(statement, assertionNamespace, "AuthnContext");
  const classRef = context ? optionalDirectChild(context, assertionNamespace, "AuthnContextClassRef") : null;
  return {
    authnInstant: attributeValue(statement, "AuthnInstant"),
    sessionIndex: attributeValue(statement, "SessionIndex"),
    sessionNotOnOrAfter: attributeValue(statement, "SessionNotOnOrAfter"),
    authnContextClassRef: classRef ? elementText(classRef) : null,
  };
}

function bearerSubjectNotOnOrAfter(assertion: Element) {
  const subject = optionalDirectChild(assertion, assertionNamespace, "Subject");
  if (!subject) return null;
  const confirmations = directChildren(subject, assertionNamespace, "SubjectConfirmation");
  const bearer = confirmations.find((confirmation) => attributeValue(confirmation, "Method") === bearerConfirmation)
    ?? (confirmations.length === 1 ? confirmations[0] : null);
  if (!bearer) return null;
  const data = optionalDirectChild(bearer, assertionNamespace, "SubjectConfirmationData");
  return data ? attributeValue(data, "NotOnOrAfter") : null;
}

/** Read IssueInstant and expiry from a signature-verified assertion only. */
export function extractSamlAssertionTimes(assertionXml: string): SamlAssertionTimes {
  const assertion = parseRoot(assertionXml, assertionNamespace, "Assertion");
  const conditions = optionalDirectChild(assertion, assertionNamespace, "Conditions");
  return {
    assertionIssueInstant: attributeValue(assertion, "IssueInstant"),
    conditionsNotOnOrAfter: conditions ? attributeValue(conditions, "NotOnOrAfter") : null,
    subjectNotOnOrAfter: bearerSubjectNotOnOrAfter(assertion),
  };
}

function verifiedElement(xml: string, element: Element, certs: string[]) {
  const signature = serializer.serializeToString(directChild(element, signatureNamespace, "Signature"));
  const id = element.getAttribute("ID");
  if (!id) throw new Error("Missing signed SAML element ID");
  for (const publicCert of certs) {
    try {
      const verifier = new SignedXml({ publicCert, getCertFromKeyInfo: () => null });
      verifier.loadSignature(signature);
      if (!verifier.checkSignature(xml)) continue;
      const references = verifier.getSignedReferences();
      if (references.length !== 1) continue;
      const verified = parseRoot(references[0], element.namespaceURI!, element.localName!);
      if (verified.getAttribute("ID") === id) return references[0];
    } catch {
      // Try the next explicitly configured signing certificate for IdP key rotation.
    }
  }
  throw new Error(`Invalid SAML ${element.localName} signature`);
}

export async function verifyWorkspaceSamlAssertion(input: {
  rawResponse: string;
  sp: samlify.ServiceProviderInstance;
  idp: samlify.IdentityProviderInstance;
  encrypted: boolean;
  requireAssertionSignature: boolean;
  requireResponseSignature: boolean;
  requestId: string;
  recipient: string;
  audience: string;
  member: boolean;
}) {
  const { idp, sp, encrypted, requestId, recipient, audience, member } = input;
  const certs = [idp.entityMeta.getX509Certificate("signing")].flat(Infinity)
    .filter((value): value is string => typeof value === "string" && Boolean(value.trim()))
    .map((cert) => `-----BEGIN CERTIFICATE-----\n${samlify.Utility.normalizeCerString(cert)}\n-----END CERTIFICATE-----`);
  if (!certs.length) throw new Error("Missing trusted SAML signing certificate");
  if (!input.requireResponseSignature && !input.requireAssertionSignature) {
    throw new Error("SAML requires a trusted response or assertion signature");
  }

  const xml = Buffer.from(input.rawResponse, "base64").toString("utf8");
  const response = parseRoot(xml, protocolNamespace, "Response");
  const envelope = input.requireResponseSignature ? verifiedElement(xml, response, certs) : xml;
  const clear = encrypted ? (await samlify.SamlLib.decryptAssertion(sp, envelope))[0] : envelope;
  const assertionElement = directChild(parseRoot(clear, protocolNamespace, "Response"), assertionNamespace, "Assertion");
  const assertion = input.requireAssertionSignature
    ? verifiedElement(clear, assertionElement, certs)
    : serializer.serializeToString(assertionElement);

  const extracted = samlify.Extractor.extract(assertion, samlify.Extractor.loginResponseFields(assertion));
  const attributes: Record<string, unknown> = extracted.attributes ?? {};
  if (extracted.issuer !== idp.entityMeta.getEntityID()) throw new Error("SAML assertion issuer mismatch");

  const fields = samlify.Extractor.extract(assertion, [
    { key: "conditions", localPath: ["Assertion", "Conditions"], attributes: ["NotBefore", "NotOnOrAfter"] },
    { key: "audience", localPath: ["Assertion", "Conditions", "AudienceRestriction", "Audience"], attributes: [] },
    { key: "restriction", localPath: ["Assertion", "Conditions", "AudienceRestriction"], attributes: [], context: true },
    { key: "confirmation", localPath: ["Assertion", "Subject", "SubjectConfirmation"], attributes: [], context: true },
    { key: "method", localPath: ["Assertion", "Subject", "SubjectConfirmation"], attributes: ["Method"] },
    { key: "binding", localPath: ["Assertion", "Subject", "SubjectConfirmation", "SubjectConfirmationData"], attributes: ["InResponseTo", "Recipient", "NotOnOrAfter"] },
    { key: "format", localPath: ["Assertion", "Subject", "NameID"], attributes: ["Format"] },
    { key: "nameId", localPath: ["Assertion", "Subject", "NameID"], attributes: [] },
  ]);
  if (!fields.conditions || Array.isArray(fields.conditions)) {
    throw new Error("Expected one SAML assertion Conditions element");
  }
  const now = Date.now();
  assertSamlConditionsTimeWindow(fields.conditions, now);

  const audiences = stringRoles(fields.audience);
  const binding = fields.binding;
  if (!binding || typeof binding !== "object" || Array.isArray(binding)) {
    throw new Error("Expected one SAML SubjectConfirmationData element");
  }
  const expiry = Date.parse(firstString(binding.notOnOrAfter) ?? "");
  if (typeof fields.restriction !== "string" || !audiences.includes(audience)
    || typeof fields.confirmation !== "string" || fields.method !== "urn:oasis:names:tc:SAML:2.0:cm:bearer"
    || binding.inResponseTo !== requestId || binding.recipient !== recipient
    || !Number.isFinite(expiry) || expiry <= now) {
    throw new Error("Invalid SAML subject confirmation");
  }

  const authn = extractSamlAuthnStatement(assertion);
  const times = extractSamlAssertionTimes(assertion);
  if (!member) return { extracted, identity: null, authn, times };
  const objectId = firstString(attributes["http://schemas.microsoft.com/identity/claims/objectidentifier"]);
  const persistentNameId = fields.format === "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent"
    ? firstString(fields.nameId) : undefined;
  const subject = objectId ? `object:${objectId}` : persistentNameId ? `nameid:${persistentNameId}` : null;
  if (!subject) throw new Error("Missing stable SAML subject");

  return {
    extracted,
    identity: {
      issuer: idp.entityMeta.getEntityID(),
      subject,
      roles: stringRoles(attributes["http://schemas.microsoft.com/ws/2008/06/identity/claims/role"]),
    },
    authn,
    times,
  };
}
