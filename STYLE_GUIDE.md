# Atomic Entra SSO Toolkit style guide

Use an industrial blueprint treatment for the diagnostic workspace. Use matte
surfaces, thin structural lines, left-aligned copy, and a compact technical
type system. Reserve the brightest treatment for the primary action and the
current selection.

## Color and surface tokens

The source of truth is [app/globals.css](app/globals.css). RGB channels in CSS
also power the opacity-aware aliases in [tailwind.config.js](tailwind.config.js).
Use the semantic Tailwind classes in components.

| Role | Exact value | CSS variable | Tailwind |
| --- | --- | --- | --- |
| Canvas | `#0A0A0B` | `--atomic-bg` | `bg-background` |
| Elevated surface | `#111215` | `--atomic-panel` | `bg-card` |
| Structural line | `#24262D` | `--atomic-border` | `border-border` |
| Primary action and active selection | `#DFF140` | `--atomic-accent` | `bg-primary`, `text-primary` |
| Text on primary | `#0A0A0B` | `--atomic-bg` | `text-primary-foreground` |
| Pass and verified active assertion | `#00E676` | `--atomic-pass` | `text-success` |
| Fail and error | `#FF3B30` | `--atomic-fail` | `text-destructive` |
| Caution and lab notices | `#F59E0B` | `--atomic-caution` | `text-caution` |
| Primary text | `#F4F4F6` | `--atomic-text` | `text-foreground` |
| Secondary copy | `#9CA3AF` | `--atomic-muted` | `text-muted-foreground` |
| Low-emphasis technical metadata | `#6B7280` | `--atomic-dim` | `text-metadata` |
| Terminal | `#070708` | `--atomic-terminal` | `bg-terminal` |

Keep panels flat with a **1 px** border. Use **0 px** for panel seams and **2 px**
for controls or bordered primitives that need a visible corner. Use a
32 px blueprint grid at low contrast in selected regions. Apply
`blueprint-crosshairs` to a framed module to mark opposing corners. Leave enough
margin for the marks. They are decorative and ignore pointer input. Let
neighboring modules share one divider. Use borders rather than elevation
shadows for grouping. Focus rings remain available for keyboard indication.

Use readable secondary text for essential timestamps, labels, and status
explanations. Reserve the metadata token for low-emphasis markings. Pair each
semantic color with text. In a decoder, **signature present** and **not expired**
describe observations. Use a green **PASS** only for an actual check result.

## Type and spacing

Both type families load through Next.js from [app/layout.tsx](app/layout.tsx).
Use **Inter** for UI copy and headings and **JetBrains Mono** for labels, badges,
IDs, claims, and protocol payloads.

| Role | Scale | Treatment |
| --- | --- | --- |
| Landing headline | 36 px mobile, 60 px small desktop, 72 px wide | Semibold, 1.04 line height, `-0.02em` |
| Application title | 30 px mobile, 36 px desktop | Semibold, `-0.02em` |
| Section title | 24 px mobile, 30 px desktop | Semibold, `-0.02em` |
| Body and help | 16 px body, 14 px supporting text | Inter, comfortable line height |
| Technical label and status | 12 px | JetBrains Mono, uppercase, `0.08em` |
| Token or XML | 14 px input, 12 px dense output | JetBrains Mono, preserve case and line breaks |

Use 8, 12, 16, 20, 24, and 32 px spacing increments in panels. Start with
a single mobile column. Keep values wrappable and raw output independently
scrollable. Use numbered monospace module names for stable navigation areas,
such as `[02] CLAIMS_INSPECTOR`. Use a 1.5 px Lucide stroke for interface icons.
Hide redundant icons from assistive technology.

## Copy-paste patterns

### Blueprint module and action

```tsx
import { ScanLine } from "lucide-react";

export function TestModule() {
  return (
    <section className="blueprint-crosshairs atomic-panel p-4 sm:p-6">
      <h2 className="atomic-label flex items-center gap-2">
        <ScanLine size={16} strokeWidth={1.5} aria-hidden="true" />
        [01] AUTH_FLOWS
      </h2>
      <p className="my-3 text-sm text-muted-foreground">Run a configured SSO test.</p>
      <a href="/dashboard" className="atomic-button atomic-button-primary">Open dashboard</a>
    </section>
  );
}
```

### Protocol toggle and terminal

```tsx
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export function ProtocolInput() {
  return (
    <Tabs defaultValue="oidc" className="atomic-panel">
      <div className="border-b p-4">
        <TabsList aria-label="Decoder protocol">
          <TabsTrigger value="oidc">OIDC / JWT</TabsTrigger>
          <TabsTrigger value="saml">SAML Assertion</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="oidc" className="space-y-2 p-4">
        <label htmlFor="jwt-input" className="atomic-label block">Paste JWT</label>
        <textarea id="jwt-input" className="terminal-input" spellCheck={false} />
      </TabsContent>
      <TabsContent value="saml" className="space-y-2 p-4">
        <label htmlFor="saml-input" className="atomic-label block">Paste SAML assertion</label>
        <textarea id="saml-input" className="terminal-input" spellCheck={false} />
      </TabsContent>
    </Tabs>
  );
}
```

Use accessible tabs for related panels. Keep input labels visible, and connect
error messages with `aria-describedby`. Mark form errors as alerts. Prefix
browser-only decoder disclosures with an accurate privacy explanation, such as
`CLIENT_SIDE_ONLY :: ZERO_STORAGE`, when input stays in the current page.

### Verdict and lab notice

```tsx
<div className="flex flex-wrap gap-2">
  <span className="atomic-status" data-tone="pass">PASS</span>
  <span className="atomic-status" data-tone="fail">FAIL</span>
</div>

<aside className="atomic-caution mt-4 p-4" aria-labelledby="test-notice">
  <h2 id="test-notice" className="atomic-label text-caution">Testing Tool Only</h2>
  <p className="mt-1 text-sm text-muted-foreground">Use a test tenant and synthetic identities.</p>
</aside>
```

The caution panel uses a **3 px** amber left border and a low-opacity diagonal
hatch. Use it for a real risk or environment limitation. Keep the hatch behind
matte text surfaces and at a contrast that preserves legibility.

## Styling audit

The previous theme maintained separate RGB/hex and HSL palettes for custom UI
and Tailwind primitives. The replacement maps both through one palette. The
landing and inspection views previously used gradient or shadowed surfaces,
local status colors, oversized rounding, and separate tab and field treatments.
Those views now use the shared patterns above. Shared controls inherit the
theme. When extending setup, history, and settings screens, migrate local
color or spacing overrides as those screens are revised.

## Review checklist

- Check 320, 390, 768, and 1440 px widths and browser zoom.
- Run through both decoder panels by keyboard and with a pointer. Keep tab
  focus visible, and keep long claim names and values inside their panels.
- Verify primary actions, active states, and status messages with text as well
  as color. Use 44 px touch targets for primary actions and protocol tabs.
- Use the shared card, control, status, and terminal classes. Replace locally
  hard-coded legacy colors when editing an existing view. Existing
  `btn-pill` classes map to the square button pattern.

[Live patterns in code](app/page.tsx) · [Public decoder](components/FreeInspector.tsx) · [Authenticated inspector](app/inspector/page.tsx)
