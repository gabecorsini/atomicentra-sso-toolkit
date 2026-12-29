import NextAuth from "next-auth";
import Resend from "next-auth/providers/resend";
import { emailSignInEnabled } from "@/lib/email-sign-in";
import GitHub from "next-auth/providers/github";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { db } from "@/db";
import { users, accounts, sessions, verificationTokens, workspaces } from "@/db/schema";
import { ensureOwnedWorkspace } from "@/lib/workspace-provisioning";
import { headers } from "next/headers";
import { checkRateLimit } from "@/lib/ratelimit";
import { eq } from "drizzle-orm";
import { touchWorkspaceActivity } from "@/lib/workspace-activity";

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: {
    maxAge: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24 * 7, // non-rolling: only resets on re-auth
  },
  adapter: DrizzleAdapter(db, {
    usersTable: users,
    accountsTable: accounts,
    sessionsTable: sessions,
    verificationTokensTable: verificationTokens,
  }),
  providers: [
    ...(emailSignInEnabled ? [Resend({
      apiKey: process.env.RESEND_API_KEY,
      from: process.env.RESEND_FROM_EMAIL,
      maxAge: 15 * 60,
    })] : []),
    GitHub({
      // Auth.js keeps the account identifiers separately from the provider token fields.
      account: () => ({}),
      // Prefer the documented names, and accept Auth.js's AUTH_GITHUB_* names used in Vercel.
      clientId: process.env.GITHUB_CLIENT_ID?.trim() || process.env.AUTH_GITHUB_ID,
      clientSecret: process.env.GITHUB_CLIENT_SECRET?.trim() || process.env.AUTH_GITHUB_SECRET,
    }),
  ],
  callbacks: {
    async signIn({ account, user, email }) {
      if (account?.provider !== "resend") return true;
      if (!user.id) return false;
      const confirmation = "/api/auth/verify-request?provider=resend&type=email";
      if (email?.verificationRequest) {
        const limit = await checkRateLimit({ headers: await headers() }, "email-sign-in");
        if (!limit.allowed) return confirmation;
      }
      const [linked] = await db.select({ provider: accounts.provider }).from(accounts)
        .where(eq(accounts.userId, user.id)).limit(1);
      return linked && email?.verificationRequest ? confirmation : !linked;
    },
    async session({ session, user }) {
      session.user.id = user.id;
      const ws = await db
        .select()
        .from(workspaces)
        .where(eq(workspaces.userId, user.id))
        .limit(1);
      if (ws.length > 0) {
        (session.user as any).workspaceId = ws[0].id;
        (session.user as any).workspaceSlug = ws[0].slug;
        // Bump activity on each session refresh (at most once per updateAge window)
        await touchWorkspaceActivity(ws[0].id);
      }
      return session;
    },
  },
  events: {
    async createUser({ user }) {
      if (!user.id) throw new Error("Cannot provision a workspace without a user ID");
      await ensureOwnedWorkspace({ ...user, id: user.id });
    },
  },
  pages: { signIn: "/login" },
});
