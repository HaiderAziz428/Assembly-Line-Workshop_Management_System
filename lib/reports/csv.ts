/**
 * CSV for the report exports.
 *
 * Pure, and in its own module so a script can import it without dragging in
 * the database client — ES imports are hoisted, so a script that loads
 * `.env.local` at the top still evaluates its imports first.
 *
 * Values go out raw: paisa as integers, dates as ISO, no thousands
 * separators and no "Rs". The owner or their accountant opens this in Excel
 * and needs to do arithmetic on it, which "Rs 8,450" makes impossible.
 */
export function toCsv(rows: Record<string, unknown>[]): string {
  if (rows.length === 0) return "";

  const headers = Object.keys(rows[0]!);
  const escape = (v: unknown) => {
    if (v === null || v === undefined) return "";
    const s = v instanceof Date ? v.toISOString() : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  return [
    headers.join(","),
    ...rows.map((r) => headers.map((h) => escape(r[h])).join(",")),
  ].join("\n");
}
