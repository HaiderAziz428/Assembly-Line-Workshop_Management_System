import type { UserRole } from "@/lib/db/schema";

/**
 * Who may see what, in one file with no server imports, so the proxy, the
 * navigation and the server guards all read the same answer.
 *
 * Hiding a link here is a convenience. The real gate is requireUser() and
 * requireAdminPage() in lib/auth-guard.ts, close to the data.
 */

/** `owner` is the admin. The stored value predates the word. */
export const ROLE_LABEL: Record<UserRole, string> = {
  owner: "Admin",
  employee: "Employee",
};

/** Deliberately `=== "owner"`: an unknown or missing role gets employee views. */
export const isAdminRole = (role: unknown): boolean => role === "owner";

export const homePathFor = (role: unknown): string =>
  isAdminRole(role) ? "/dashboard" : "/jobs";

const ADMIN_ONLY_PREFIXES = [
  "/dashboard",
  "/stock",
  "/expenses",
  "/reports",
  "/settings",
  "/staff",
] as const;

/**
 * The invoice *list* is workshop-wide money, so it is admin-only. A single
 * invoice stays open: with the admin away, somebody has to issue the bill for
 * the car in front of them and record what the customer paid.
 */
export function isAdminOnlyPath(pathname: string): boolean {
  if (pathname === "/invoices") return true;
  return ADMIN_ONLY_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}
