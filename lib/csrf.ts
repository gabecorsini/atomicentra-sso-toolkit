import { NextRequest, NextResponse } from "next/server";
import { getToolkitOrigin } from "@/lib/toolkit-origin";

export function enforceSameOrigin(req: NextRequest): NextResponse | null {
  const expectedOrigin = getToolkitOrigin();
  // Credentialed browser actions use the configured deployment as their origin.
  if (!expectedOrigin || req.headers.get("origin") !== expectedOrigin) {
    return NextResponse.json({ error: "CSRF validation failed" }, { status: 403 });
  }

  return null;
}
