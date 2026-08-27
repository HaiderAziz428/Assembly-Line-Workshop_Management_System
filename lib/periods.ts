import { PK_TIMEZONE } from "@/lib/dates";

/**
 * Report periods, expressed as Pakistani calendar days.
 *
 * Every boundary in this application is a day in Multan, never a day in UTC.
 * A payment at 03:00 on 12 August is stored as 22:00 UTC on the 11th;
 * grouping by the UTC date puts it in the wrong day and the owner's daily
 * total will not match the cash drawer.
 *
 * These helpers therefore work in `yyyy-MM-dd` strings, and the SQL casts
 * with `at time zone 'Asia/Karachi'`. No `new Date()` boundary ever reaches
 * a query.
 */
export type DayKey = string; // yyyy-MM-dd, Pakistani calendar

export type PeriodKey =
  | "today"
  | "yesterday"
  | "week"
  | "last_week"
  | "month"
  | "last_month"
  | "year"
  | "custom";

export type Period = {
  key: PeriodKey;
  label: string;
  from: DayKey;
  to: DayKey;
};

const fmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: PK_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Today in Multan. */
export function todayPK(now: Date = new Date()): DayKey {
  return fmt.format(now);
}

/** Parses a yyyy-MM-dd key into its parts, with no timezone involved. */
function parts(day: DayKey): [number, number, number] {
  const [y, m, d] = day.split("-").map(Number);
  return [y ?? 1970, m ?? 1, d ?? 1];
}

/** Days are shifted arithmetically, never through a local Date. */
export function addDays(day: DayKey, delta: number): DayKey {
  const [y, m, d] = parts(day);
  const t = Date.UTC(y, m - 1, d) + delta * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

export function addMonths(day: DayKey, delta: number): DayKey {
  const [y, m, d] = parts(day);
  const target = new Date(Date.UTC(y, m - 1 + delta, 1));
  // Clamp: 31 Jan minus a month is 28 or 29 Feb, not 3 March.
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return `${target.getUTCFullYear()}-${String(target.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(d, lastDay)).padStart(2, "0")}`;
}

/** Monday, per the brief. */
export function startOfWeek(day: DayKey): DayKey {
  const [y, m, d] = parts(day);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  const backToMonday = (dow + 6) % 7;
  return addDays(day, -backToMonday);
}

export function endOfWeek(day: DayKey): DayKey {
  return addDays(startOfWeek(day), 6);
}

export function startOfMonth(day: DayKey): DayKey {
  const [y, m] = parts(day);
  return `${y}-${String(m).padStart(2, "0")}-01`;
}

export function endOfMonth(day: DayKey): DayKey {
  const [y, m] = parts(day);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
}

export function daysBetween(from: DayKey, to: DayKey): number {
  const [fy, fm, fd] = parts(from);
  const [ty, tm, td] = parts(to);
  return Math.round(
    (Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000,
  );
}

/** Every day in the range, inclusive — so a chart can show empty days. */
export function eachDay(from: DayKey, to: DayKey): DayKey[] {
  const out: DayKey[] = [];
  const n = daysBetween(from, to);
  for (let i = 0; i <= n; i++) out.push(addDays(from, i));
  return out;
}

export function resolvePeriod(
  key: PeriodKey,
  custom?: { from?: string; to?: string },
  now: Date = new Date(),
): Period {
  const today = todayPK(now);

  switch (key) {
    case "today":
      return { key, label: "Today", from: today, to: today };
    case "yesterday": {
      const d = addDays(today, -1);
      return { key, label: "Yesterday", from: d, to: d };
    }
    case "week":
      return {
        key,
        label: "This week",
        from: startOfWeek(today),
        to: endOfWeek(today),
      };
    case "last_week": {
      const lastMonday = addDays(startOfWeek(today), -7);
      return {
        key,
        label: "Last week",
        from: lastMonday,
        to: addDays(lastMonday, 6),
      };
    }
    case "month":
      return {
        key,
        label: "This month",
        from: startOfMonth(today),
        to: endOfMonth(today),
      };
    case "last_month": {
      const inLast = addMonths(startOfMonth(today), -1);
      return {
        key,
        label: "Last month",
        from: startOfMonth(inLast),
        to: endOfMonth(inLast),
      };
    }
    case "year":
      return {
        key,
        label: "This year",
        from: `${parts(today)[0]}-01-01`,
        to: `${parts(today)[0]}-12-31`,
      };
    case "custom": {
      const from = custom?.from && isDayKey(custom.from) ? custom.from : today;
      const to = custom?.to && isDayKey(custom.to) ? custom.to : today;
      // A backwards range is a slip, not an empty report.
      return from <= to
        ? { key, label: "Custom", from, to }
        : { key, label: "Custom", from: to, to: from };
    }
  }
}

/**
 * The equivalent stretch immediately before this one, for the comparison.
 * A month compares against the previous calendar month rather than "31 days
 * ago", so February is not permanently down against January.
 */
export function previousPeriod(period: Period): Period {
  if (period.key === "month" || period.key === "last_month") {
    const inPrevious = addMonths(period.from, -1);
    return {
      ...period,
      label: "previous month",
      from: startOfMonth(inPrevious),
      to: endOfMonth(inPrevious),
    };
  }

  const span = daysBetween(period.from, period.to) + 1;
  return {
    ...period,
    label: "previous period",
    from: addDays(period.from, -span),
    to: addDays(period.to, -span),
  };
}

export function isDayKey(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

/** Percentage change, or null when the previous period had nothing to compare. */
export function percentChange(
  current: number,
  previous: number,
): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}

const DAY_LABEL = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
});

/** "12 Aug" — the key is already a Pakistani day, so format it as-is in UTC. */
export function formatDayKey(day: DayKey): string {
  const [y, m, d] = parts(day);
  return DAY_LABEL.format(new Date(Date.UTC(y, m - 1, d)));
}
