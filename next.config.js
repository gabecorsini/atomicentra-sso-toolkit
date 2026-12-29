/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ["node-forge", "samlify"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
      ...[
        "/api/lab/:path*",
        "/api/oidc/attempt/:path*",
        "/sp/:workspaceId/oidc/callback",
        "/sp/:workspaceId/saml/acs",
      ].map(source => ({
        source,
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      })),
    ];
  },
};

module.exports = nextConfig;
