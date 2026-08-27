import { formatInTimeZone, fromZonedTime, toZonedTime } from "date-fns-tz";

/**
 * The server runs in UTC. Reports are read by a person standing in Multan.
 * "Today's revenue" means the calendar day in Pakistan, not in UTC.
 *
 * Everything is stored as `timestamptz`. Convert at the boundary of a report
 * query — never rely on the server's local time.
 *
 * Pakistan is UTC+5 with no daylight saving.
 */
export const PK_TIMEZONE = "Asia/Karachi" as const;

/**
 * The current instant expressed as PK wall clock. The returned Date's *local*
 * getters (getHours, getDate…) read Pakistani time.
 *
 * Use it for display and for deriving a calendar day. Never persist it and
 * never compare it against a raw UTC instant — use `new Date()` for that.
 */
export const nowInPK = (): Date => toZonedTime(new Date(), PK_TIMEZONE);

/** The Pakistani calendar day of `d`, as "yyyy-MM-dd". */
export const pkDateKey = (d: Date = new Date()): string =>
  formatInTimeZone(d, PK_TIMEZONE, "yyyy-MM-dd");

/** The instant at which the Pakistani calendar day containing `d` begins. */
export const startOfDayPK = (d: Date = new Date()): Date =>
  fromZonedTime(`${pkDateKey(d)}T00:00:00.000`, PK_TIMEZONE);

/** The last representable instant of the Pakistani calendar day containing `d`. */
export const endOfDayPK = (d: Date = new Date()): Date =>
  fromZonedTime(`${pkDateKey(d)}T23:59:59.999`, PK_TIMEZONE);

/**
 * An inclusive range of Pakistani calendar days, as UTC instants ready to hand
 * to a `between` in SQL. `pkDayRange(d, d)` is a single day.
 */
export const pkDayRange = (
  from: Date,
  to: Date = from,
): { start: Date; end: Date } => ({
  start: startOfDayPK(from),
  end: endOfDayPK(to),
});

/** Format an instant in Pakistani time. Defaults to "27 Aug 2026". */
export const formatPK = (d: Date, pattern = "d MMM yyyy"): string =>
  formatInTimeZone(d, PK_TIMEZONE, pattern);

/** "Thursday, 27 August 2026" — the header date line. */
export const formatPKLongDate = (d: Date = new Date()): string =>
  formatInTimeZone(d, PK_TIMEZONE, "EEEE, d MMMM yyyy");
