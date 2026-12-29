import nextVitals from "eslint-config-next/core-web-vitals";

export default [
  ...nextVitals,
  {
    files: ["app/oidc/OidcResultPanel.tsx", "components/FreeInspector.tsx"],
    rules: { "react-hooks/purity": "off" },
  },
  {
    rules: {
      // Preserve the existing lint policy while migrating the Next.js toolchain.
      "react-hooks/set-state-in-effect": "off",
    },
  },
];
