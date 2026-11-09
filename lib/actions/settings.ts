"use server";

import { signIn } from "@/lib/auth";
import { compare, hash } from "bcryptjs";
import { eq, sql } from "drizzle-orm";
import { revalidatePath, updateTag } from "next/cache";

import type { ActionResult } from "@/lib/actions/customers";
import { DESTRUCTIVE_ROLES, getCurrentUser, requireUser } from "@/lib/auth-guard";
import { db } from "@/lib/db";
import { app_settings, reminder_rules, users } from "@/lib/db/schema";
import { SETTINGS_TAG } from "@/lib/settings-db";
import { uniqueSlug } from "@/lib/settings";
import {
  changePasswordSchema,
  expenseCategoriesSchema,
  invoiceSettingsSchema,
  reminderRuleSchema,
  workshopSettingsSchema,
} from "@/lib/validation/settings";

/**
 * Writing settings. Reads live in lib/settings-db.ts, which is not a
 * "use server" module and therefore is not exposed as an endpoint.
 */

function issues(error: { issues: { path: PropertyKey[]; message: string }[] }) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "");
    if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return { error: error.issues[0]?.message ?? "Check the form", fieldErrors };
}

const value = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v : undefined;
};

/**
 * Settings are read on every invoice render and cached for an hour.
 * `updateTag` expires that immediately, so the person who just corrected
 * the workshop address does not print another invoice with the old one.
 */
function invalidateSettings() {
  updateTag(SETTINGS_TAG);
  revalidatePath("/settings");
  revalidatePath("/invoices", "layout");
}

/**
 * Upsert against the one row. `onConflictDoUpdate` rather than a read then
 * a write: two people saving at once should not create a second row, and
 * the check constraint would reject it anyway.
 */
async function saveSettings(patch: Partial<typeof app_settings.$inferInsert>) {
  await db
    .insert(app_settings)
    .values({ id: 1, ...patch, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: app_settings.id,
      set: { ...patch, updatedAt: new Date() },
    });
}

export async function updateWorkshopSettings(
  formData: FormData,
): Promise<ActionResult> {
  await requireUser(DESTRUCTIVE_ROLES);

  const parsed = workshopSettingsSchema.safeParse({
    workshopName: value(formData, "workshopName"),
    workshopTrade: value(formData, "workshopTrade"),
    workshopAddress: value(formData, "workshopAddress"),
    workshopPhone: value(formData, "workshopPhone"),
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  await saveSettings({
    workshopName: parsed.data.workshopName,
    workshopTrade: parsed.data.workshopTrade ?? null,
    workshopAddress: parsed.data.workshopAddress,
    workshopPhone: parsed.data.workshopPhone,
  });

  invalidateSettings();
  return { ok: true, data: undefined };
}

export async function updateInvoiceSettings(
  formData: FormData,
): Promise<ActionResult> {
  await requireUser(DESTRUCTIVE_ROLES);

  const parsed = invoiceSettingsSchema.safeParse({
    invoicePrefix: value(formData, "invoicePrefix"),
    defaultTaxBp: value(formData, "defaultTaxPercent") ?? "",
    invoiceFooter: value(formData, "invoiceFooter"),
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  await saveSettings({
    invoicePrefix: parsed.data.invoicePrefix,
    defaultTaxBp: parsed.data.defaultTaxBp,
    invoiceFooter: parsed.data.invoiceFooter ?? null,
  });

  invalidateSettings();
  return { ok: true, data: undefined };
}

export async function updateExpenseCategories(
  formData: FormData,
): Promise<ActionResult> {
  await requireUser(DESTRUCTIVE_ROLES);

  // The form posts parallel arrays: a hidden slug per row (blank for a row
  // the user just added) and the label they typed.
  const slugs = formData.getAll("categorySlug").map(String);
  const labels = formData.getAll("categoryLabel").map(String);

  const rows = labels
    .map((label, i) => ({ slug: slugs[i]?.trim() || undefined, label }))
    .filter((r) => r.label.trim() !== "");

  const parsed = expenseCategoriesSchema.safeParse(rows);
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  // An existing row keeps its slug; a new one gets a fresh, non-colliding
  // slug generated once and then never touched again.
  const taken = new Set(parsed.data.flatMap((r) => (r.slug ? [r.slug] : [])));
  const resolved = parsed.data.map((r) => {
    if (r.slug) return { slug: r.slug, label: r.label };
    const slug = uniqueSlug(r.label, taken);
    taken.add(slug);
    return { slug, label: r.label };
  });

  await saveSettings({ expenseCategories: JSON.stringify(resolved) });

  invalidateSettings();
  updateTag("reports");
  revalidatePath("/expenses");
  return { ok: true, data: undefined };
}

/* ── reminder rules ──────────────────────────────────────────────────── */

function ruleValues(formData: FormData) {
  return {
    id: value(formData, "id") || undefined,
    matchText: value(formData, "matchText"),
    label: value(formData, "label"),
    type: value(formData, "type"),
    intervalKm: value(formData, "intervalKm") ?? "",
    intervalMonths: value(formData, "intervalMonths") ?? "",
    active: value(formData, "active") ?? "yes",
  };
}

export async function saveReminderRule(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  await requireUser(DESTRUCTIVE_ROLES);

  const parsed = reminderRuleSchema.safeParse(ruleValues(formData));
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  const { id, ...rule } = parsed.data;

  if (id) {
    await db
      .update(reminder_rules)
      .set({ ...rule, updatedAt: new Date() })
      .where(eq(reminder_rules.id, id));
    invalidateSettings();
    return { ok: true, data: { id } };
  }

  // The unique index on lower(match_text) is what actually prevents a
  // duplicate; this turns the constraint violation into a sentence.
  const existing = await db
    .select({ id: reminder_rules.id })
    .from(reminder_rules)
    .where(sql`lower(${reminder_rules.matchText}) = ${rule.matchText}`)
    .limit(1);

  if (existing.length > 0) {
    return {
      ok: false,
      error: `There is already a rule matching "${rule.matchText}"`,
      fieldErrors: { matchText: "Already used by another rule" },
    };
  }

  const [row] = await db
    .insert(reminder_rules)
    .values({ ...rule, sortOrder: 99 })
    .returning({ id: reminder_rules.id });

  if (!row) return { ok: false, error: "Could not save that rule" };

  invalidateSettings();
  return { ok: true, data: { id: row.id } };
}

export async function deleteReminderRule(id: string): Promise<ActionResult> {
  await requireUser(DESTRUCTIVE_ROLES);

  // Hard delete: rules generate reminders, they do not own them. Reminders
  // already raised keep their label and are unaffected.
  await db.delete(reminder_rules).where(eq(reminder_rules.id, id));

  invalidateSettings();
  return { ok: true, data: undefined };
}

/* ── password ────────────────────────────────────────────────────────── */

export async function changePassword(
  formData: FormData,
): Promise<ActionResult> {
  // Deliberately not role-gated: anyone signed in may change their OWN
  // password, and the current password below is the real check.
  const user = await getCurrentUser();

  const parsed = changePasswordSchema.safeParse({
    currentPassword: value(formData, "currentPassword") ?? "",
    newPassword: value(formData, "newPassword") ?? "",
    confirmPassword: value(formData, "confirmPassword") ?? "",
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  const [row] = await db
    .select({ hash: users.passwordHash })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  if (!row) return { ok: false, error: "Could not find your account" };

  const correct = await compare(parsed.data.currentPassword, row.hash);
  if (!correct) {
    return {
      ok: false,
      error: "That is not your current password",
      fieldErrors: { currentPassword: "Not correct" },
    };
  }

  await db
    .update(users)
    .set({
      passwordHash: await hash(parsed.data.newPassword, 12),
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id));

  // The new hash ends every session issued under the old password, which is
  // the point on any other device. This one is signed straight back in.
  try {
    await signIn("credentials", {
      email: user.email,
      password: parsed.data.newPassword,
      redirect: false,
    });
  } catch {
    // The password has changed either way; the next click asks them to sign in.
  }

  revalidatePath("/settings");
  revalidatePath("/account");
  return { ok: true, data: undefined };
}
