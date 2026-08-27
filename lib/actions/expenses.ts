"use server";

import { and, desc, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";

import type { ActionResult } from "@/lib/actions/customers";
import { getCurrentUser } from "@/lib/auth-guard";
import { db } from "@/lib/db";
import {
  EXPENSE_CATEGORIES,
  expenses,
  type Expense,
  type ExpenseCategory,
} from "@/lib/db/schema";
import { isDayKey, todayPK, type DayKey } from "@/lib/periods";
import { moneySchema, optionalTextSchema, uuidSchema } from "@/lib/validation/common";

const expenseSchema = z.object({
  category: z.enum(EXPENSE_CATEGORIES, { error: "Choose a category" }),
  description: z
    .string()
    .trim()
    .min(1, "What was it for?")
    .max(300),
  amountPaisa: moneySchema,
  /** The date it applies to, so last week's receipt lands in last week. */
  spentOn: z
    .string()
    .trim()
    .refine(isDayKey, "Pick a date"),
  vendor: optionalTextSchema,
  note: optionalTextSchema,
});

const updateExpenseSchema = expenseSchema.extend({ id: uuidSchema });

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

const formValues = (fd: FormData) => ({
  category: value(fd, "category"),
  description: value(fd, "description"),
  amountPaisa: value(fd, "amount"),
  spentOn: value(fd, "spentOn"),
  vendor: value(fd, "vendor"),
  note: value(fd, "note"),
});

/**
 * Reports are cached for a minute; the person who just typed an expense
 * should not wait it out. `updateTag` expires it immediately rather than
 * serving stale — read-your-own-writes, which is exactly this case.
 */
function invalidateReports() {
  updateTag("reports");
  revalidatePath("/expenses");
  revalidatePath("/reports");
  revalidatePath("/dashboard");
}

export async function createExpense(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  await getCurrentUser();

  const parsed = expenseSchema.safeParse(formValues(formData));
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  const [row] = await db
    .insert(expenses)
    .values({
      category: parsed.data.category,
      description: parsed.data.description,
      amountPaisa: parsed.data.amountPaisa,
      spentOn: parsed.data.spentOn,
      vendor: parsed.data.vendor ?? null,
      note: parsed.data.note ?? null,
    })
    .returning({ id: expenses.id });

  if (!row) return { ok: false, error: "Could not save that expense" };

  invalidateReports();
  return { ok: true, data: { id: row.id } };
}

export async function updateExpense(
  formData: FormData,
): Promise<ActionResult<{ id: string }>> {
  await getCurrentUser();

  const parsed = updateExpenseSchema.safeParse({
    ...formValues(formData),
    id: value(formData, "id"),
  });
  if (!parsed.success) return { ok: false, ...issues(parsed.error) };

  await db
    .update(expenses)
    .set({
      category: parsed.data.category,
      description: parsed.data.description,
      amountPaisa: parsed.data.amountPaisa,
      spentOn: parsed.data.spentOn,
      vendor: parsed.data.vendor ?? null,
      note: parsed.data.note ?? null,
      updatedAt: new Date(),
    })
    .where(and(eq(expenses.id, parsed.data.id), isNull(expenses.deletedAt)));

  invalidateReports();
  return { ok: true, data: { id: parsed.data.id } };
}

export async function softDeleteExpense(id: string): Promise<ActionResult> {
  await getCurrentUser();

  await db
    .update(expenses)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(expenses.id, id), isNull(expenses.deletedAt)));

  invalidateReports();
  return { ok: true, data: undefined };
}

export type ExpenseListResult = {
  rows: Expense[];
  totalPaisa: number;
  byCategory: { category: ExpenseCategory; totalPaisa: number }[];
};

export async function listExpenses(filter: {
  from: DayKey;
  to: DayKey;
  category?: ExpenseCategory;
}): Promise<ExpenseListResult> {
  await getCurrentUser();

  const where = and(
    isNull(expenses.deletedAt),
    gte(expenses.spentOn, filter.from),
    lte(expenses.spentOn, filter.to),
    filter.category ? eq(expenses.category, filter.category) : undefined,
  );

  const [rows, totals] = await Promise.all([
    db.select().from(expenses).where(where).orderBy(desc(expenses.spentOn)).limit(500),
    db
      .select({
        category: expenses.category,
        total: sql<number>`coalesce(sum(${expenses.amountPaisa}), 0)::bigint`,
      })
      .from(expenses)
      .where(
        and(
          isNull(expenses.deletedAt),
          gte(expenses.spentOn, filter.from),
          lte(expenses.spentOn, filter.to),
        ),
      )
      .groupBy(expenses.category),
  ]);

  const byCategory = totals.map((t) => ({
    category: t.category,
    totalPaisa: Number(t.total),
  }));

  return {
    rows,
    // The header total ignores the category filter deliberately: it is the
    // month's spend, not the spend of whatever is currently on screen.
    totalPaisa: byCategory.reduce((s, c) => s + c.totalPaisa, 0),
    byCategory,
  };
}

export async function getExpense(id: string): Promise<Expense | null> {
  await getCurrentUser();

  const [row] = await db
    .select()
    .from(expenses)
    .where(and(eq(expenses.id, id), isNull(expenses.deletedAt)))
    .limit(1);

  return row ?? null;
}

/** Today in Multan, for the date field's default. */
export async function defaultSpentOn(): Promise<DayKey> {
  await getCurrentUser();
  return todayPK();
}
