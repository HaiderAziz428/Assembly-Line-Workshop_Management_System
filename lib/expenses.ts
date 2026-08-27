import type { ExpenseCategory } from "@/lib/db/schema";

export const EXPENSE_CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  rent: "Rent",
  salary: "Salary",
  utilities: "Utilities",
  tools: "Tools",
  fuel: "Fuel",
  market_run: "Market run",
  misc: "Miscellaneous",
};

/**
 * Muted, distinguishable tones. Deliberately not gold — that is reserved for
 * the single primary action on a screen.
 */
export const EXPENSE_CATEGORY_TONE: Record<ExpenseCategory, string> = {
  rent: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
  salary: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
  utilities: "bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-200",
  tools: "bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200",
  fuel: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
  market_run:
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  misc: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
};
