import { randomBytes } from "node:crypto";

import type { InvoiceStatus, PaymentMethod } from "@/lib/db/schema";

/**
 * INV-2026-0041.
 *
 * The prefix comes from Settings. It applies to invoices issued from now
 * on and never rewrites an existing invoice_no — that number is on paper
 * in a customer's hand, and the immutability trigger would refuse anyway.
 */
export function formatInvoiceNo(
  year: number,
  seq: number,
  prefix = "INV",
): string {
  return `${prefix}-${year}-${String(seq).padStart(4, "0")}`;
}

/**
 * The only credential on the public invoice link, so it must be long,
 * random, and never sequential. 24 random bytes is 32 url-safe characters.
 */
export const PUBLIC_TOKEN_LENGTH = 32;

export function generatePublicToken(): string {
  return randomBytes(24).toString("base64url");
}

/**
 * Status is derived from the payments, never typed by a user.
 *
 *   void     if the invoice has been voided
 *   paid     if the money in covers the total
 *   partial  if any money has come in
 *   unpaid   otherwise
 *
 * A zero-total invoice with no payments counts as paid — there is nothing
 * left to collect, and leaving it in receivables would be noise.
 */
export function deriveStatus({
  totalPaisa,
  paidPaisa,
  voidedAt,
}: {
  totalPaisa: number;
  paidPaisa: number;
  voidedAt?: Date | null;
}): InvoiceStatus {
  if (voidedAt) return "void";
  if (paidPaisa >= totalPaisa) return "paid";
  if (paidPaisa > 0) return "partial";
  return "unpaid";
}

/** What is still owed. A voided invoice is owed nothing. */
export function balancePaisa({
  totalPaisa,
  paidPaisa,
  voidedAt,
}: {
  totalPaisa: number;
  paidPaisa: number;
  voidedAt?: Date | null;
}): number {
  if (voidedAt) return 0;
  return Math.max(0, totalPaisa - paidPaisa);
}

/**
 * Invoice totals, in integer paisa throughout.
 *
 * The invoice-level discount comes off the sum of the lines, then tax is
 * applied to what remains — taxing before the discount would overcharge.
 */
export function invoiceTotals({
  lineTotalsPaisa,
  discountPaisa = 0,
  taxPercent = 0,
}: {
  lineTotalsPaisa: readonly number[];
  discountPaisa?: number;
  taxPercent?: number;
}): { subtotalPaisa: number; discountPaisa: number; taxPaisa: number; totalPaisa: number } {
  for (const line of lineTotalsPaisa) {
    if (!Number.isInteger(line)) {
      throw new TypeError(`line total must be an integer number of paisa: ${line}`);
    }
  }
  if (!Number.isInteger(discountPaisa)) {
    throw new TypeError("discountPaisa must be an integer number of paisa");
  }

  const subtotalPaisa = lineTotalsPaisa.reduce((sum, n) => sum + n, 0);

  // A discount larger than the invoice is a typo, not a credit note.
  const appliedDiscount = Math.min(Math.max(0, discountPaisa), subtotalPaisa);
  const taxable = subtotalPaisa - appliedDiscount;
  const taxPaisa = Math.round((taxable * taxPercent) / 100);

  return {
    subtotalPaisa,
    discountPaisa: appliedDiscount,
    taxPaisa,
    totalPaisa: taxable + taxPaisa,
  };
}

/**
 * Overpayment is almost always a typo — a digit too many on a phone keypad.
 * Returns the reason to refuse, or null when the payment is acceptable.
 */
export function paymentRefusal({
  amountPaisa,
  balancePaisa: balance,
  voided,
}: {
  amountPaisa: number;
  balancePaisa: number;
  voided: boolean;
}): string | null {
  if (voided) return "This invoice was voided. Payments cannot be added to it.";
  if (!Number.isInteger(amountPaisa)) return "Enter a valid amount";
  if (amountPaisa <= 0) return "Amount must be more than zero";
  if (balance <= 0) return "This invoice is already paid in full";
  if (amountPaisa > balance) {
    return `That is more than the outstanding balance. The balance is ${(balance / 100).toFixed(0)} rupees.`;
  }
  return null;
}

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: "Cash",
  bank: "Bank transfer",
  easypaisa: "Easypaisa",
  jazzcash: "JazzCash",
  card: "Card",
  other: "Other",
};

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  unpaid: "Unpaid",
  partial: "Part paid",
  paid: "Paid",
  void: "Void",
};

export const INVOICE_STATUS_TONE: Record<InvoiceStatus, string> = {
  unpaid: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
  partial: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  paid: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  void: "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
};

/**
 * The WhatsApp message. Sent as text with a link, because wa.me cannot carry
 * a file — where the browser supports it we share the PDF itself instead.
 */
export function whatsappMessage({
  invoiceNo,
  vehicleReg,
  vehicleDesc,
  totalPaisa,
  paidPaisa,
  publicUrl,
  workshopName,
  workshopPhone,
}: {
  invoiceNo: string;
  vehicleReg: string;
  vehicleDesc: string;
  totalPaisa: number;
  paidPaisa: number;
  publicUrl: string;
  workshopName: string;
  workshopPhone: string;
}): string {
  const rs = (paisa: number) =>
    `Rs ${Math.round(paisa / 100).toLocaleString("en-PK")}`;
  const balance = Math.max(0, totalPaisa - paidPaisa);

  const lines = [
    `${workshopName} Car Workshop`,
    `Invoice ${invoiceNo}`,
    `${vehicleReg} · ${vehicleDesc}`,
    "",
    `Total:   ${rs(totalPaisa)}`,
  ];

  if (paidPaisa > 0) lines.push(`Paid:    ${rs(paidPaisa)}`);
  if (balance > 0) lines.push(`Balance: ${rs(balance)}`);

  lines.push("", `View invoice: ${publicUrl}`, workshopPhone);
  return lines.join("\n");
}
