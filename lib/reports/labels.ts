/**
 * Presentation constants and shapes for the reports.
 *
 * Deliberately separate from `queries.ts`: that module imports the database
 * client, and a Client Component importing a label from it would drag the
 * whole driver into the browser bundle.
 */

export type RevenueBasis = "collected" | "invoiced";

export const BASIS_LABEL: Record<RevenueBasis, string> = {
  collected: "Collected",
  invoiced: "Invoiced",
};

/** Every report must say which of the two numbers it is showing. */
export const BASIS_HELP: Record<RevenueBasis, string> = {
  collected: "Money actually received in this period, whenever it was invoiced.",
  invoiced: "Value of invoices issued in this period, paid or not.",
};

export type AgeingBucket = "0-7" | "8-30" | "31-60" | "60+";

export const BUCKET_LABEL: Record<AgeingBucket, string> = {
  "0-7": "0–7 days",
  "8-30": "8–30 days",
  "31-60": "31–60 days",
  "60+": "Over 60 days",
};

export function ageingBucket(days: number): AgeingBucket {
  if (days <= 7) return "0-7";
  if (days <= 30) return "8-30";
  if (days <= 60) return "31-60";
  return "60+";
}

export type AgeingRow = {
  id: string;
  invoiceNo: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  vehicleReg: string;
  publicToken: string;
  issuedAt: Date;
  totalPaisa: number;
  paidPaisa: number;
  balancePaisa: number;
  daysOutstanding: number;
  bucket: AgeingBucket;
};
