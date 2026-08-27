import type { ReminderType } from "@/lib/db/schema";
import { formatReg, toWhatsAppNumber } from "@/lib/phone";
import { addMonths, daysBetween, endOfMonth, type DayKey } from "@/lib/periods";

/**
 * Service reminders — the pure half.
 *
 * No database import: this module is unit-tested, imported by Client
 * Components for labels, and called from the delivery flow on the server.
 */

export const REMINDER_TYPE_LABEL: Record<ReminderType, string> = {
  service: "Service",
  inspection: "Inspection",
  custom: "Custom",
};

/**
 * How close the odometer has to get before a reminder counts as due.
 *
 * The odometer only changes when the car next visits, so this is not a
 * countdown — it is "the last reading we have is within a service of the
 * target". 500 km is roughly a fortnight of ordinary city driving.
 */
export const ODOMETER_TOLERANCE_KM = 500;

export type ReminderBucket = "overdue" | "due" | "upcoming";

export const BUCKET_LABEL: Record<ReminderBucket, string> = {
  overdue: "Overdue",
  due: "Due this month",
  upcoming: "Upcoming",
};

/** A rule, reduced to what the matching actually needs. */
export type MatchableRule = {
  id?: string;
  matchText: string;
  label: string;
  type: ReminderType;
  intervalKm: number | null;
  intervalMonths: number | null;
};

/** A reminder, reduced to what the due calculation actually needs. */
export type DueInput = {
  dueDate: DayKey | null;
  dueOdometer: number | null;
};

/** "5,000 km or 6 months" — whichever the rule actually specifies. */
export function describeInterval(
  intervalKm: number | null,
  intervalMonths: number | null,
): string {
  const parts: string[] = [];
  if (intervalKm !== null) parts.push(`${intervalKm.toLocaleString("en-PK")} km`);
  if (intervalMonths !== null) {
    parts.push(intervalMonths === 1 ? "1 month" : `${intervalMonths} months`);
  }

  if (parts.length === 0) return "no interval set";
  // "or", not "and": whichever lands first is what makes it due.
  return parts.join(" or ");
}

/**
 * What a delivered job suggests reminding the customer about.
 *
 * Matched case-insensitively against every line item description, which is
 * why the rules are single words: "oil" catches "Engine oil change",
 * "Oil filter and oil" and "OIL CHANGE 5W30" alike.
 *
 * One reminder per rule, not per matching line — a job that lists both
 * "Engine oil" and "Oil filter" should not offer the same oil change twice.
 */
export function suggestReminders({
  descriptions,
  rules,
  deliveredOn,
  odometerKm,
}: {
  descriptions: string[];
  rules: MatchableRule[];
  deliveredOn: DayKey;
  odometerKm: number | null;
}): {
  ruleId?: string;
  label: string;
  type: ReminderType;
  dueDate: DayKey | null;
  dueOdometer: number | null;
}[] {
  const haystack = descriptions.map((d) => d.toLowerCase());

  return rules
    .filter((rule) => {
      const needle = rule.matchText.trim().toLowerCase();
      return needle.length > 0 && haystack.some((d) => d.includes(needle));
    })
    .map((rule) => ({
      ruleId: rule.id,
      label: rule.label,
      type: rule.type,
      dueDate:
        rule.intervalMonths !== null
          ? addMonths(deliveredOn, rule.intervalMonths)
          : null,
      /*
       * An odometer target needs a reading to count up from. A job card
       * with no odometer still produces a date-based reminder, which is
       * the case most worth catching anyway — a car that never comes back
       * never updates its odometer.
       */
      dueOdometer:
        rule.intervalKm !== null && odometerKm !== null
          ? odometerKm + rule.intervalKm
          : null,
    }))
    /*
     * A rule with only a km interval, applied to a job with no odometer,
     * would produce a reminder with neither target. The database check
     * constraint refuses that row, so drop it here with an explanation
     * rather than letting the insert fail.
     */
    .filter((r) => r.dueDate !== null || r.dueOdometer !== null);
}

/**
 * Is this reminder due?
 *
 * Either the date has passed, OR the vehicle's latest recorded odometer is
 * within 500 km of the target. Not both — a car doing 30,000 km a year
 * reaches its next oil change long before six months are up, and a car
 * that sits in a garage reaches six months without turning a wheel. The
 * workshop wants to hear about both.
 */
export function isDue(
  reminder: DueInput,
  {
    today,
    latestOdometerKm,
  }: { today: DayKey; latestOdometerKm: number | null },
): boolean {
  if (reminder.dueDate !== null && reminder.dueDate <= today) return true;

  if (reminder.dueOdometer !== null && latestOdometerKm !== null) {
    return latestOdometerKm >= reminder.dueOdometer - ODOMETER_TOLERANCE_KM;
  }

  return false;
}

/**
 * Which of the three groups on /reminders this belongs in.
 *
 * A reminder that is due on odometer but has no date is "due" rather than
 * "upcoming": there is no date to sort it by, and it is due now.
 */
export function bucketFor(
  reminder: DueInput,
  context: { today: DayKey; latestOdometerKm: number | null },
): ReminderBucket {
  const { today } = context;

  if (reminder.dueDate !== null && reminder.dueDate < today) return "overdue";
  if (isDue(reminder, context)) return "due";
  if (reminder.dueDate !== null && reminder.dueDate <= endOfMonth(today)) {
    return "due";
  }
  return "upcoming";
}

/** "3 days overdue", "due in 12 days", "due today". */
export function describeDue(
  reminder: DueInput,
  today: DayKey,
): string {
  if (reminder.dueDate === null) {
    return reminder.dueOdometer !== null
      ? `at ${reminder.dueOdometer.toLocaleString("en-PK")} km`
      : "no target";
  }

  const days = daysBetween(today, reminder.dueDate);
  if (days === 0) return "due today";
  if (days < 0) {
    const n = Math.abs(days);
    return n === 1 ? "1 day overdue" : `${n} days overdue`;
  }
  return days === 1 ? "due tomorrow" : `due in ${days} days`;
}

/**
 * The reminder message, in the Urdu-in-Latin-script the workshop actually
 * uses with customers. Not translated to English: the person reading it on
 * their phone is a Multan car owner, not a spec reviewer.
 */
export function reminderMessage({
  customerName,
  make,
  model,
  registration,
  label,
  workshopName,
  workshopPhone,
}: {
  customerName: string;
  make: string | null;
  model: string | null;
  registration: string;
  label: string;
  workshopName: string;
  workshopPhone: string;
}): string {
  const vehicle = [make, model].filter(Boolean).join(" ").trim();
  const described = vehicle
    ? `${vehicle} (${formatReg(registration)})`
    : formatReg(registration);

  return [
    `Assalam o Alaikum ${customerName}, ${workshopName} se.`,
    `Aap ki ${described} ka ${label} due hai.`,
    "Booking ke liye reply karein.",
    workshopPhone,
  ].join("\n");
}

/** wa.me link for the message above. */
export function reminderWhatsAppUrl(
  phone: string,
  message: string,
): string {
  return `https://wa.me/${toWhatsAppNumber(phone)}?text=${encodeURIComponent(message)}`;
}

/** Snoozing pushes the date out; the odometer target is left alone. */
export const SNOOZE_DAYS = 30;
