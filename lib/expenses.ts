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
const BUILTIN_TONE: Record<ExpenseCategory, string> = {
  rent: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
  salary: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
  utilities: "bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-200",
  tools: "bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200",
  fuel: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
  market_run:
    "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  misc: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
};

/**
 * A tone for any slug, including one the workshop added in Settings after
 * this file was written. Chosen by hashing the slug so the same category
 * keeps the same colour between renders — a badge that changes colour on
 * refresh reads as a bug.
 */
const SPARE_TONES = [
  "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-200",
  "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200",
  "bg-pink-100 text-pink-800 dark:bg-pink-950 dark:text-pink-200",
  "bg-lime-100 text-lime-900 dark:bg-lime-950 dark:text-lime-200",
];

export function expenseCategoryTone(slug: string): string {
  const builtin = BUILTIN_TONE[slug as ExpenseCategory];
  if (builtin) return builtin;

  let hash = 0;
  for (const ch of slug) hash = (hash * 31 + ch.charCodeAt(0)) % 100_000;
  return SPARE_TONES[hash % SPARE_TONES.length]!;
}
