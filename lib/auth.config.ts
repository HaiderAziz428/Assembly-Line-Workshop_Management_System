import type { NextAuthConfig } from "next-auth";

import type { UserRole } from "@/lib/db/schema";

/**
 * The edge-safe half of the auth config. `proxy.ts` imports only this — it
 * must not pull in bcrypt or the Postgres driver.
 *
 * A token with no role is left without one. Falling back to a default here
 * would hand admin to anything malformed; lib/auth-guard.ts reads the real
 * role from the database anyway.
 */
export const authConfig = {
  pages: {
    signIn: "/login",
  },
  session: { strategy: "jwt" },
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id as string;
        token.role = user.role;
        token.sessionKey = user.sessionKey;
      }
      return token;
    },
    session({ session, token }) {
      if (token.id) session.user.id = token.id as string;
      session.user.role = token.role as UserRole | undefined;
      session.user.sessionKey = token.sessionKey as string | undefined;
      return session;
    },
  },
} satisfies NextAuthConfig;
