# V1 design framework

The interface follows the tester's sequence: select a protocol, configure the
provider, verify readiness, run a test, and explain the outcome. Name a primary
action for each screen and preserve context on return from the provider.

## Navigation and screen contracts

| Area | Default action and information |
| --- | --- |
| Home | Choose **Decode a sample** or **Run a verified test**. Explain who can see each result. |
| Workspace | Show protocol readiness, **Run SAML test** and **Run OIDC test**, a copyable member link, and recent outcomes. |
| Setup | One editor per protocol. Steps are **Copy values**, **Configure Entra**, **Connect provider**, **Check and run**. Keep advanced request options and profiles in collapsible sections. |
| Result | Lead with **Verified**, **Verification failed**, **Policy denied**, or **Pending**, and a plain-language reason. Show separate sections for verification, received claims, and test access. Offer **Run again**, **Compare**, and **Copy correlation ID**. |
| History | Search recent runs by protocol, time, result, and test persona. Open from a labeled link. On phones use a stacked row or card with one clear detail action. |
| Settings | Keep workspace ownership, live member rules, and credentials here. Explain impact before changing an option that ends sessions. |

## Visual and interaction rules

- Use the blueprint theme's shared surface, border, typography, action, focus,
  and status tokens. Verify contrast for every state. See the [style guide](../../STYLE_GUIDE.md)
  for exact values, spacing, and component recipes.
- Use shared Button, Input, Select, Dialog, Alert, and Tabs from the existing
  component library. Standardize page headings, form rows, verdict badges,
  error summaries, and JSON panels before building more screens.
- Prefer visible step instructions and field examples that use the workspace's
  actual URLs. Keep labels above inputs. Use **Copy ACS URL** and similar
  action-specific labels. Confirm copies through a polite live region.
- Preserve saved input after recoverable errors, and distinguish invalid,
  pending, saved, unavailable, and empty states. Show provider messages through
  sanitized categories with a correlation ID and a concrete next action.
- Show structured claims first. Wrap long values. Use an independently
  scrollable area for raw JSON, with keyboard access and explicit copy
  actions. Clearly label decoded sample, verified assertion, verified ID
  token, and UserInfo. Use text for every verdict alongside color.
- Make sensitive configuration and credential fields owner-only. Allow gradual
  disclosure of advanced fields. Use a focus-managed dialog with a clear
  impact message for replacing a configuration or deleting evidence.

## Phone and accessibility acceptance

Full provider configuration is a desktop-first workflow. Phone users can sign
in, start an existing SAML or OIDC test, read trust and access outcomes, copy a
correlation ID, review recent runs, and sign out. Keep the current result state
through redirects and mobile browser history. Use one scroll container where
possible, a viewport-aware shell, and a drawer with Escape, contained focus,
and focus return.

Target WCAG 2.2 AA. Test 320, 390, 768, and 1440 px viewports and 200% browser
zoom. Use at least 44 by 44 CSS pixels for primary touch controls where
practical. Verify keyboard traversal, visible focus, readable labels,
accessible status messages, drawer behavior, and one screen reader pass.
Run and inspect a result in current iOS Safari and Android Chrome, and perform
full setup in desktop Chromium plus Safari or Firefox.

[WCAG 2.2](https://www.w3.org/TR/WCAG22/) · [Current shell](../../components/AppShell.tsx) · [UI primitives](../../components/ui)
