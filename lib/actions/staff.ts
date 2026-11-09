"use server";

import { hash } from "bcryptjs";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

import type { ActionResult } from "@/lib/actions/customers";
import { ADMIN_ROLES, requireUser } from "@/lib/auth-guard";
import { db } from "@/lib/db";
import { users, type UserRole } from "@/lib/db/schema";
import {
  createEmployeeSchema,
  resetPasswordSchema,
  setEmployeeActiveSchema,
} from "@/lib/validation/staff";

/**
 * Accounts are managed here, and every write is limited to rows with the
 * `employee` role. That one condition is what stops a crafted request from
 * resetting the admin's password or locking the admin out.
 */

function issues(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "");
    if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return { error: error.issues[0]?.message ?? "Check the form", fieldErrors };
}

function text(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
}

export type StaffRow = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
};

export async function listStaff(): Promise<StaffRow[]> {
  await requireUser(ADMIN_ROLES);

  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      active: sql<boolean>`${users.deletedAt} is null`,
    })
    .from(users)
    .orderBy(asc(users.role), asc(users.name));

  // "owner" sorts after "employee"; the admin belongs at the top.
  return rows.sort(
    (a, b) => Number(b.role === "owner") - Number(a.role === "owner"),
  );
}

const TAKEN = "That email already has an account";
const TAKEN_BY_REMOVED =
  "That email belongs to a switched-off account. Turn it back on in the list instead.";

export async function createEmployee(
  formData: FormData,
): Promise<ActionResult> {
  await requireUser(ADMIN_ROLES);

  const parsed = createEmployeeSchema.safeParse({
    name: text(formData, "name"),
    email: text(formData, "email"),
    password: text(formData, "password"),
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };
  const { name, email, password } = parsed.data;

  const [existing] = await db
    .select({ deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (existing) {
    const error = existing.deletedAt ? TAKEN_BY_REMOVED : TAKEN;
    return { ok: false, error, fieldErrors: { email: error } };
  }

  const passwordHash = await hash(password, 12);

  try {
    await db
      .insert(users)
      .values({ name, email, passwordHash, role: "employee" });
  } catch (err) {
    // Two admins pressing the button at once: the index catches the second.
    const code = (err as { cause?: { code?: string } }).cause?.code;
    if (code === "23505") {
      return { ok: false, error: TAKEN, fieldErrors: { email: TAKEN } };
    }
    throw err;
  }

  revalidatePath("/staff");
  return { ok: true, data: undefined };
}

/** A new password ends every session the employee already has open. */
export async function resetEmployeePassword(
  formData: FormData,
): Promise<ActionResult> {
  await requireUser(ADMIN_ROLES);

  const parsed = resetPasswordSchema.safeParse({
    id: text(formData, "id"),
    password: text(formData, "password"),
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  const updated = await db
    .update(users)
    .set({
      passwordHash: await hash(parsed.data.password, 12),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(users.id, parsed.data.id),
        eq(users.role, "employee"),
        isNull(users.deletedAt),
      ),
    )
    .returning({ id: users.id });

  if (updated.length === 0) {
    return { ok: false, error: "That employee account no longer exists" };
  }

  revalidatePath("/staff");
  return { ok: true, data: undefined };
}

/**
 * Switched off rather than deleted: stock movements still point at who made
 * them. Takes effect on the employee's next click.
 */
export async function setEmployeeActive(
  formData: FormData,
): Promise<ActionResult> {
  await requireUser(ADMIN_ROLES);

  const parsed = setEmployeeActiveSchema.safeParse({
    id: text(formData, "id"),
    active: text(formData, "active"),
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  const updated = await db
    .update(users)
    .set({
      deletedAt: parsed.data.active ? null : new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(users.id, parsed.data.id), eq(users.role, "employee")))
    .returning({ id: users.id });

  if (updated.length === 0) {
    return { ok: false, error: "That employee account no longer exists" };
  }

  revalidatePath("/staff");
  return { ok: true, data: undefined };
}
