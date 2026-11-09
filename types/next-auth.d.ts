import type { DefaultSession } from "next-auth";

import type { UserRole } from "@/lib/db/schema";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role?: UserRole;
      sessionKey?: string;
    } & DefaultSession["user"];
  }

  interface User {
    role?: UserRole;
    sessionKey?: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: UserRole;
    /** Fingerprint of the password hash. See lib/session-key.ts. */
    sessionKey?: string;
  }
}
