import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { readWorkspaceLogin, workspaceSessionCookie } from "@/lib/workspace-sso";

const protectedPaths = [
  "/lab",
  "/api/lab",
  "/dashboard",
  "/inspector",
  "/history",
  "/api/saml",
  "/api/oidc",
  "/api/claim-rules",
  "/api/workspace",
  "/saml",
  "/oidc",
  "/settings",
];

export default auth(async (req) => {
  const token = req.cookies.get(workspaceSessionCookie)?.value;
  if (token) {
    const session = await readWorkspaceLogin(token);
    if (!session?.isAdmin) {
      if (req.nextUrl.pathname.startsWith("/api/")) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      return NextResponse.redirect(new URL("/workspace", req.url));
    }
  } else if (!req.auth?.user?.id) {
    const pathname = req.nextUrl.pathname;
    if (protectedPaths.some((p) => pathname.startsWith(p))) {
      return NextResponse.redirect(new URL("/login", req.url));
    }
  }
});

export const config = {
  matcher: [
    "/lab/:path*",
    "/api/lab/:path*",
    "/dashboard/:path*",
    "/inspector/:path*",
    "/history/:path*",
    "/api/saml/:path*",
    "/api/oidc/:path*",
    "/api/claim-rules/:path*",
    "/api/workspace/:path*",
    "/saml/:path*",
    "/oidc/:path*",
    "/settings/:path*",
  ],
};
