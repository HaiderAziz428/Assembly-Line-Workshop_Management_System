/**
 * Money is always an integer number of paisa. Never a float, never a
 * `number` of rupees. Rs. 1,250.50 is 125050.
 *
 * Storage is exact; display is rounded to whole rupees.
 */

/** Rs. 1,250.50 (or "1,250.50") -> 125050 */
export const toPaisa = (rupees: string | number): number => {
  const n = typeof rupees === "number" ? rupees : Number(stripGrouping(rupees));
  if (!Number.isFinite(n)) {
    throw new TypeError(`toPaisa: not a number: ${String(rupees)}`);
  }
  return Math.round(n * 100);
};

/** 125050 -> 1250.5 — only for display or export, never for arithmetic. */
export const fromPaisa = (paisa: number): number => {
  assertPaisa(paisa);
  return paisa / 100;
};

/** 125050 -> "Rs 1,251" (rounded display, exact storage) */
export const formatPKR = (paisa: number): string => {
  assertPaisa(paisa);
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })
    .format(paisa / 100)
    // en-PK renders the symbol as "PKR" or "Rs" depending on the ICU build.
    // Normalise so the app never shows two different currency prefixes.
    .replace(/^(PKR|Rs\.?|₨)\s*/u, "Rs ");
};

/** Exact integer sum. Use this instead of `.reduce((a, b) => a + b)` on floats. */
export const sumPaisa = (values: readonly number[]): number =>
  values.reduce<number>((total, v) => {
    assertPaisa(v);
    return total + v;
  }, 0);

function assertPaisa(paisa: number): void {
  if (!Number.isInteger(paisa)) {
    throw new TypeError(`Expected an integer number of paisa, got ${paisa}`);
  }
}

/** "1,250.50" -> "1250.50"; also tolerates a leading "Rs" and stray spaces. */
function stripGrouping(raw: string): string {
  return raw.trim().replace(/^(Rs\.?|PKR|₨)\s*/iu, "").replace(/,/g, "");
}
