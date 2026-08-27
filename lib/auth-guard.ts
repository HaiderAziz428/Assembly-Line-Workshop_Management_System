import { auth } from "@/lib/auth";
import type { UserRole } from "@/lib/db/schema";

export class UnauthenticatedError extends Error {
  constructor() {
    super("Not signed in");
    this.name = "UnauthenticatedError";
  }
}

export type CurrentUser = {
  id: string;
  email: string;
  name: string;
  role: string;
};

/**
 * Throws if the caller is not signed in. Call this at the top of every Server
 * Action from Phase 1 onward — middleware protects pages, not actions.
 */
export async function getCurrentUser(): Promise<CurrentUser> {
  const session = await auth();
  const user = session?.user;

  if (!user?.id || !user.email) throw new UnauthenticatedError();

  return {
    id: user.id,
    email: user.email,
    name: user.name ?? user.email,
    role: user.role ?? "owner",
  };
}

/**
 * Roles, as groundwork.
 *
 * The `role` column has existed since Phase 0 and nothing has read it until
 * now. The workshop runs on one shared login whose role is `owner`, so every
 * check below passes today and the login behaves exactly as it always has.
 *
 * The point is that when a second person gets an account, the destructive
 * actions are already guarded and nobody has to remember which ones they
 * were. Applied to voids, deletes, settings and reports only — never to
 * anything the counter needs during a normal day.
 */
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
  if (!roles.includes(user.role as UserRole)) {
    throw new ForbiddenError();
  }
}

/** Signed in AND permitted, in one call — the usual case. */
export async function requireUser(
  roles: readonly UserRole[],
): Promise<CurrentUser> {
  const user = await getCurrentUser();
  requireRole(user, roles);
  return user;
}

/** Who may void an invoice, delete a record, or change settings. */
export const DESTRUCTIVE_ROLES = ["owner"] as const satisfies readonly UserRole[];

/** Who may see money across the whole workshop rather than one job. */
export const REPORT_ROLES = ["owner"] as const satisfies readonly UserRole[];
