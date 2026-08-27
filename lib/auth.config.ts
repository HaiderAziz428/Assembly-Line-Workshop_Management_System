import type { NextAuthConfig } from "next-auth";

import type { UserRole } from "@/lib/db/schema";

/**
 * The edge-safe half of the auth config. `middleware.ts` imports only this —
 * it must not pull in bcrypt or the Postgres driver, neither of which runs on
 * the edge runtime.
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
        token.role = (user as { role?: UserRole }).role ?? "owner";
      }
      return token;
    },
    session({ session, token }) {
      const id = token.id as string | undefined;
      const role = token.role as UserRole | undefined;
      if (id) session.user.id = id;
      session.user.role = role ?? "owner";
      return session;
    },
  },
} satisfies NextAuthConfig;
