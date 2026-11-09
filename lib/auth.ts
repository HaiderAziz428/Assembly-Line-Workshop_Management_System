import { compare } from "bcryptjs";
import { and, eq, isNull } from "drizzle-orm";
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";

import { authConfig } from "@/lib/auth.config";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { clientKey, rateLimit } from "@/lib/rate-limit";
import { sessionKeyFor } from "@/lib/session-key";
import { credentialsSchema } from "@/lib/validation/auth";

/** Sign-in attempts allowed per address and email, per 15 minutes. */
const LOGIN_ATTEMPTS = 10;
const LOGIN_WINDOW_MS = 15 * 60_000;

/**
 * Compared against when the email is unknown, so a wrong email takes as long
 * as a wrong password and the response does not reveal who has an account.
 */
const DUMMY_HASH =
  "$2b$12$.IlqQ/k.yP.4L1UG6PFY5uveNHg9u3qXxYBow5rJrJih8GuGXaQPO";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(raw, request) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;

        const { email, password } = parsed.data;

        // Lives here rather than in loginAction: the auth endpoint can be
        // posted to directly, and this is the one place both paths share.
        const limit = rateLimit(`login:${clientKey(request.headers)}:${email}`, {
          limit: LOGIN_ATTEMPTS,
          windowMs: LOGIN_WINDOW_MS,
        });
        if (!limit.ok) return null;

        const [user] = await db
          .select()
          .from(users)
          .where(and(eq(users.email, email), isNull(users.deletedAt)))
          .limit(1);

        const ok = await compare(password, user?.passwordHash ?? DUMMY_HASH);
        if (!user || !ok) return null;

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          sessionKey: sessionKeyFor(user.passwordHash),
        };
      },
    }),
  ],
});
