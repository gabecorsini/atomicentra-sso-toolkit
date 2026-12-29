import { getToolkitOrigin } from "@/lib/toolkit-origin";
import { enforceSameOrigin } from "@/lib/csrf";
import { readWorkspaceLogin, revokeWorkspaceLogin, workspaceCookieOptions, workspaceSessionCookie } from "@/lib/workspace-sso";
import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  const rejected = enforceSameOrigin(req);
  if (rejected) return rejected;

  const token = req.cookies.get(workspaceSessionCookie)?.value;
  const session = await readWorkspaceLogin(token);
  await revokeWorkspaceLogin(token);
  const path = session ? `/workspace/sign-in/${session.login.workspaceId}` : "/login";
  const baseUrl = getToolkitOrigin() ?? req.url;
  const response = req.headers.get("accept") === "application/json"
    ? NextResponse.json({ workspaceSession: Boolean(token), path })
    : NextResponse.redirect(new URL(path, baseUrl), 303);
  response.cookies.set(workspaceSessionCookie, "", workspaceCookieOptions(0));
  return response;
}
