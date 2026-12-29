import { Info } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

export function OidcInfoPanel() {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <Info className="h-4 w-4 text-muted-foreground" />
          OIDC reference (Microsoft Entra)
        </CardTitle>
      </CardHeader>
      <CardContent>
        <Accordion type="multiple" className="w-full">
          <AccordionItem value="entra-setup">
            <AccordionTrigger>Configure and troubleshoot Entra sign-in</AccordionTrigger>
            <AccordionContent>
              Register the displayed redirect URI under Authentication → Web. Use the directory ID, application ID,
              and an unexpired client secret value. If Entra reports AADSTS50011, compare the entire callback
              URI with this deployment. For elevated access, assign the app role in Users and groups and
              match its value to the workspace role setting.
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="response-types">
            <AccordionTrigger>Response Types</AccordionTrigger>
            <AccordionContent>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li>
                  <code className="font-mono text-foreground">code</code>: Returns an authorization code for
                  server-side token exchange; default and most secure option.
                </li>
                <li>
                  <code className="font-mono text-foreground">id_token</code>: Implicit ID-token flow that
                  returns an ID token directly; requires <code className="font-mono">nonce</code>, has no refresh
                  token, and is a legacy flow.
                </li>
                <li>
                  <code className="font-mono text-foreground">token</code>: Implicit access-token flow that returns
                  an access token directly in the fragment; deprecated for new apps.
                </li>
                <li>
                  <code className="font-mono text-foreground">code id_token</code>: Hybrid flow returning code + ID
                  token for immediate identity checks plus server-side code exchange; requires{" "}
                  <code className="font-mono">nonce</code>.
                </li>
                <li>
                  <code className="font-mono text-foreground">code token</code>: Hybrid flow returning code + access
                  token; less common, short-lived access token plus server-side code exchange, requires{" "}
                  <code className="font-mono">nonce</code>.
                </li>
              </ul>

              <div className="mt-3 rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground space-y-1">
                <p>
                  <span className="font-medium text-foreground">Combinations:</span> <code className="font-mono">offline_access</code>{" "}
                  is meaningful only with <code className="font-mono">code</code> or hybrid flows that include{" "}
                  <code className="font-mono">code</code>; Entra ignores it for pure implicit flows.
                </p>
                <p>
                  Use <code className="font-mono">nonce</code> whenever the response includes an ID token directly
                  (for example <code className="font-mono">id_token</code> or <code className="font-mono">code id_token</code>).
                </p>
                <p>
                  Group claims require app registration manifest configuration via{" "}
                  <code className="font-mono">groupMembershipClaims</code>.
                </p>
              </div>
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="scopes">
            <AccordionTrigger>Scopes</AccordionTrigger>
            <AccordionContent>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li>
                  <code className="font-mono text-foreground">openid</code>: Required for OIDC; tells Entra to issue
                  an ID token and enables OIDC behavior.
                </li>
                <li>
                  <code className="font-mono text-foreground">profile</code>: Requests standard profile claims such
                  as name, preferred_username, given_name, family_name, and picture when available.
                </li>
                <li>
                  <code className="font-mono text-foreground">email</code>: Requests an email claim, which may be
                  absent if no email is set on the Entra account.
                </li>
                <li>
                  <code className="font-mono text-foreground">offline_access</code>: Requests refresh-token capability
                  and is meaningful with <code className="font-mono">code</code> or hybrid flows that include{" "}
                  <code className="font-mono">code</code>.
                </li>
                <li>
                  <code className="font-mono text-foreground">groups</code>: Emits Entra group object IDs when app
                  registration group claims are configured; large memberships can return overage indicators instead of
                  a full list.
                </li>
              </ul>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </CardContent>
    </Card>
  );
}