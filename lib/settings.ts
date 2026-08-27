import {
  EXPENSE_CATEGORIES,
  type AppSettings,
  type ExpenseCategory,
} from "@/lib/db/schema";
import { EXPENSE_CATEGORY_LABEL } from "@/lib/expenses";
import {
  WORKSHOP_INVOICE_ADDRESS,
  WORKSHOP_NAME,
  WORKSHOP_PHONE,
  WORKSHOP_TRADE,
  THANK_YOU,
} from "@/lib/workshop";

/**
 * Settings, resolved.
 *
 * No database import lives in this module: the invoice PDF, a Client
 * Component and a script all need these shapes, and only one of them can
 * afford to pull in the Postgres driver.
 */

export type ExpenseCategoryOption = {
  /** Stable. Written into expenses.category and never regenerated. */
  slug: string;
  label: string;
};

export type ResolvedSettings = {
  workshopName: string;
  workshopTrade: string;
  workshopAddress: string;
  workshopPhone: string;
  logoUrl: string | null;
  invoicePrefix: string;
  /** Basis points. 1750 is 17.5%. */
  defaultTaxBp: number;
  invoiceFooter: string;
  expenseCategories: ExpenseCategoryOption[];
};

/**
 * What the system is before anybody opens Settings.
 *
 * These are the details on the physical invoice pad, so a fresh install
 * prints correct invoices on day one and an empty app_settings table is a
 * working configuration rather than a broken one.
 */
export const DEFAULT_SETTINGS: ResolvedSettings = {
  workshopName: WORKSHOP_NAME,
  workshopTrade: WORKSHOP_TRADE,
  workshopAddress: WORKSHOP_INVOICE_ADDRESS,
  workshopPhone: WORKSHOP_PHONE,
  logoUrl: null,
  invoicePrefix: "INV",
  /** No tax by default. The workshop is not registered for sales tax. */
  defaultTaxBp: 0,
  invoiceFooter: THANK_YOU,
  expenseCategories: EXPENSE_CATEGORIES.map((slug) => ({
    slug,
    label: EXPENSE_CATEGORY_LABEL[slug],
  })),
};

/** Blank and whitespace-only both mean "not set", not "set to empty". */
function fallback(value: string | null | undefined, backup: string): string {
  const trimmed = value?.trim();
  return trimmed ? trimmed : backup;
}

export function parseExpenseCategories(
  raw: string | null | undefined,
): ExpenseCategoryOption[] {
  if (!raw) return DEFAULT_SETTINGS.expenseCategories;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_SETTINGS.expenseCategories;

    const rows = parsed.flatMap((entry) => {
      if (typeof entry !== "object" || entry === null) return [];
      const { slug, label } = entry as Record<string, unknown>;
      if (typeof slug !== "string" || typeof label !== "string") return [];
      const s = slug.trim();
      const l = label.trim();
      return s && l ? [{ slug: s, label: l }] : [];
    });

    // A settings row that somehow saved an empty list would leave the
    // expense form with nothing to choose. Fall back rather than break it.
    return rows.length > 0 ? rows : DEFAULT_SETTINGS.expenseCategories;
  } catch {
    return DEFAULT_SETTINGS.expenseCategories;
  }
}

/** Null columns fall through to the code defaults, one column at a time. */
export function resolveSettings(
  row: AppSettings | null | undefined,
): ResolvedSettings {
  if (!row) return DEFAULT_SETTINGS;

  return {
    workshopName: fallback(row.workshopName, DEFAULT_SETTINGS.workshopName),
    workshopTrade: fallback(row.workshopTrade, DEFAULT_SETTINGS.workshopTrade),
    workshopAddress: fallback(
      row.workshopAddress,
      DEFAULT_SETTINGS.workshopAddress,
    ),
    workshopPhone: fallback(row.workshopPhone, DEFAULT_SETTINGS.workshopPhone),
    logoUrl: row.logoUrl?.trim() || null,
    invoicePrefix: fallback(row.invoicePrefix, DEFAULT_SETTINGS.invoicePrefix),
    // 0 is a real setting, so this cannot use `||`.
    defaultTaxBp:
      row.defaultTaxBp === null || row.defaultTaxBp === undefined
        ? DEFAULT_SETTINGS.defaultTaxBp
        : row.defaultTaxBp,
    invoiceFooter: fallback(row.invoiceFooter, DEFAULT_SETTINGS.invoiceFooter),
    expenseCategories: parseExpenseCategories(row.expenseCategories),
  };
}

/**
 * Basis points to the percent a human types. 1750 -> "17.5", 0 -> "0".
 * Trailing zeroes are dropped: nobody writes 17.50%.
 */
export function bpToPercent(bp: number): string {
  return String(Math.round(bp) / 100);
}

/**
 * "17.5" -> 1750. Returns null for anything that is not a percent between
 * 0 and 100, so the caller can report it rather than store a surprise.
 */
export function percentToBp(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(trimmed)) return null;

  const bp = Math.round(Number(trimmed) * 100);
  return bp >= 0 && bp <= 10_000 ? bp : null;
}

/**
 * A slug for a newly added expense category.
 *
 * Generated once, at creation, and then stored forever. It is never
 * re-derived from the label: renaming "Fuel" to "Fuel and oil" must not
 * orphan a year of expense rows that still say `fuel`.
 */
export function slugifyCategory(label: string): string {
  const base = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);

  return base || "category";
}

/** Keeps a newly generated slug from colliding with an existing one. */
export function uniqueSlug(label: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const base = slugifyCategory(label);
  if (!used.has(base)) return base;

  for (let n = 2; n < 100; n++) {
    const candidate = `${base}_${n}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base}_${Date.now()}`;
}

/**
 * A label for a category slug, whether or not it is still in the list.
 *
 * A category removed from Settings still has last year's expenses attached
 * to it, and the report must name them rather than print a bare slug.
 */
export function categoryLabel(
  slug: string,
  categories: ExpenseCategoryOption[],
): string {
  const match = categories.find((c) => c.slug === slug);
  if (match) return match.label;

  const builtin = EXPENSE_CATEGORY_LABEL[slug as ExpenseCategory];
  if (builtin) return builtin;

  return slug.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}
