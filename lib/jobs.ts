import type { JobStatus } from "@/lib/db/schema";

/**
 * The status lifecycle.
 *
 *   received → in_progress → awaiting_parts ⇄ in_progress → ready → delivered
 *                                                                 ↘ cancelled
 *
 * A lookup table and a couple of guards is the right size for this. A state
 * machine library would be more code than the rules it encodes.
 */
const ALLOWED: Record<JobStatus, readonly JobStatus[]> = {
  received: ["in_progress", "cancelled"],
  in_progress: ["awaiting_parts", "ready", "cancelled"],
  awaiting_parts: ["in_progress", "ready", "cancelled"],
  ready: ["delivered", "in_progress", "cancelled"],
  /** Terminal. Cancel and open a new job card instead of reversing this. */
  delivered: [],
  cancelled: [],
};

export function canTransition(from: JobStatus, to: JobStatus): boolean {
  if (from === to) return false;
  return ALLOWED[from].includes(to);
}

export function nextStatuses(from: JobStatus): readonly JobStatus[] {
  return ALLOWED[from];
}

/**
 * Why a transition was refused, in the words the counter would use.
 * Returns null when the move is allowed.
 */
export function transitionError(from: JobStatus, to: JobStatus): string | null {
  if (from === to) return null;
  if (canTransition(from, to)) return null;

  if (from === "delivered") {
    return "This job was delivered. Open a new job card rather than reopening it.";
  }
  if (from === "cancelled") {
    return "This job was cancelled. Open a new job card instead.";
  }
  return `A job cannot go from ${STATUS_LABEL[from]} to ${STATUS_LABEL[to]}.`;
}

/** `in_progress` needs something to show for it: a line item or a diagnosis. */
export function requiresWorkRecorded(to: JobStatus): boolean {
  return to === "in_progress";
}

/** Cancelling requires a reason, stored in notes. */
export function requiresReason(to: JobStatus): boolean {
  return to === "cancelled";
}

export const STATUS_LABEL: Record<JobStatus, string> = {
  received: "Received",
  in_progress: "In progress",
  awaiting_parts: "Awaiting parts",
  ready: "Ready",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

/**
 * Board colours. Deliberately not gold — gold is the single primary action
 * on a screen, and a board of gold badges would say nothing.
 */
export const STATUS_TONE: Record<JobStatus, string> = {
  received: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
  in_progress: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
  awaiting_parts:
    "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  ready: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  delivered: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  cancelled: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
};

/**
 * Overdue: promised in the past and not yet ready to collect. This is the
 * board's real job — telling you which customer is about to be annoyed.
 */
export function isOverdue(
  promisedAt: Date | null,
  status: JobStatus,
  now: Date = new Date(),
): boolean {
  if (!promisedAt) return false;
  if (status === "ready" || status === "delivered" || status === "cancelled") {
    return false;
  }
  return promisedAt.getTime() < now.getTime();
}

/** "3 days", "4h", "20m" — how long the car has been sitting here. */
/** Translated by unit, since Urdu writes "2 دن" and not "2d". */
export const ELAPSED_LABEL: Record<string, string> = {
  m: "{0}m",
  h: "{0}h",
  d: "{0}d",
};

export function elapsedLabel(from: Date, now: Date = new Date()): string {
  const ms = Math.max(0, now.getTime() - from.getTime());
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

/**
 * qty * unit price - discount, in paisa.
 *
 * qty carries two decimals (half an hour of labour, 2.5 litres of oil), so
 * the multiplication is rounded to a whole paisa before the discount comes
 * off. Never let the UI compute this.
 */
export function lineTotalPaisa({
  qty,
  unitPricePaisa,
  discountPaisa = 0,
}: {
  qty: number;
  unitPricePaisa: number;
  discountPaisa?: number;
}): number {
  if (!Number.isInteger(unitPricePaisa)) {
    throw new TypeError("unitPricePaisa must be an integer number of paisa");
  }
  if (!Number.isInteger(discountPaisa)) {
    throw new TypeError("discountPaisa must be an integer number of paisa");
  }
  const gross = Math.round(qty * unitPricePaisa);
  // A discount larger than the line is a data-entry slip, not a credit note.
  return Math.max(0, gross - discountPaisa);
}

/** JC-2026-0041 */
export function formatJobNo(year: number, seq: number): string {
  return `JC-${year}-${String(seq).padStart(4, "0")}`;
}
