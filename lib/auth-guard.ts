import { and, eq, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { cache } from "react";

import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { users, type UserRole } from "@/lib/db/schema";
import { homePathFor, isAdminRole } from "@/lib/permissions";
import { sessionKeyFor } from "@/lib/session-key";

export type CurrentUser = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
};

/**
 * Who is really signed in, or null.
 *
 * The token proves who someone was when they signed in. The role, and whether
 * the account still exists, come from the database on every request, so
 * removing an employee takes effect on their very next click rather than when
 * a 30-day token runs out. Memoised per render, so a page calling this from
 * ten data functions costs one query.
 */
export const resolveUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth();
  const claimed = session?.user;
  if (!claimed?.id || !claimed.sessionKey) return null;

  const [row] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(and(eq(users.id, claimed.id), isNull(users.deletedAt)))
    .limit(1);

  if (!row || sessionKeyFor(row.passwordHash) !== claimed.sessionKey) {
    return null;
  }

  return { id: row.id, email: row.email, name: row.name, role: row.role };
});

/**
 * The signed-in user, or a redirect to the login page. Call this at the top
 * of every Server Action — the proxy protects pages, not actions.
 */
export async function getCurrentUser(): Promise<CurrentUser> {
  const user = await resolveUser();
  if (!user) redirect("/login?expired=1");
  return user;
}

export class ForbiddenError extends Error {
  constructor(message = "You do not have permission to do that") {
    super(message);
    this.name = "ForbiddenError";
  }
}

export function requireRole(
  user: CurrentUser,
  roles: readonly UserRole[],
): void {
  if (!roles.includes(user.role)) throw new ForbiddenError();
}

/** Signed in AND permitted, in one call — the usual case. */
export async function requireUser(
  roles: readonly UserRole[],
): Promise<CurrentUser> {
  const user = await getCurrentUser();
  requireRole(user, roles);
  return user;
}

/**
 * The first line of every admin-only page. An employee who reaches one gets
 * sent to their own home screen instead of an error.
 */
export async function requireAdminPage(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!isAdminRole(user.role)) redirect(homePathFor(user.role));
  return user;
}

/** Who may void an invoice, delete a record, or change settings. */
export const DESTRUCTIVE_ROLES = ["owner"] as const satisfies readonly UserRole[];

/** Who may see workshop-wide money, costs, margin, stock and staff. */
export const ADMIN_ROLES = ["owner"] as const satisfies readonly UserRole[];
