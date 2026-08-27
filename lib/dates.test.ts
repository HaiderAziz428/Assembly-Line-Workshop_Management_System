import { describe, expect, it } from "vitest";

import {
  endOfDayPK,
  formatPK,
  pkDateKey,
  pkDayRange,
  startOfDayPK,
} from "./dates";

/** Pakistan is UTC+5, no daylight saving: PK midnight is 19:00 UTC the day before. */
describe("startOfDayPK", () => {
  it("at 02:00 UTC returns the correct Pakistani calendar day", () => {
    // 02:00 UTC on 27 Aug is 07:00 in Multan on 27 Aug — still the 27th.
    const at0200Utc = new Date("2026-08-27T02:00:00.000Z");
    expect(startOfDayPK(at0200Utc).toISOString()).toBe(
      "2026-08-26T19:00:00.000Z",
    );
    expect(pkDateKey(at0200Utc)).toBe("2026-08-27");
  });

  it("late UTC evening already belongs to the next Pakistani day", () => {
    // 20:00 UTC on 27 Aug is 01:00 in Multan on 28 Aug.
    const at2000Utc = new Date("2026-08-27T20:00:00.000Z");
    expect(pkDateKey(at2000Utc)).toBe("2026-08-28");
    expect(startOfDayPK(at2000Utc).toISOString()).toBe(
      "2026-08-27T19:00:00.000Z",
    );
  });

  it("is idempotent", () => {
    const d = new Date("2026-01-15T11:30:00.000Z");
    expect(startOfDayPK(startOfDayPK(d)).toISOString()).toBe(
      startOfDayPK(d).toISOString(),
    );
  });
});

describe("endOfDayPK", () => {
  it("is the last millisecond of the Pakistani day", () => {
    const d = new Date("2026-08-27T02:00:00.000Z");
    expect(endOfDayPK(d).toISOString()).toBe("2026-08-27T18:59:59.999Z");
  });

  it("is always after the start of the same day", () => {
    const d = new Date("2026-08-27T02:00:00.000Z");
    expect(endOfDayPK(d).getTime()).toBeGreaterThan(startOfDayPK(d).getTime());
  });
});

describe("pkDayRange", () => {
  it("spans a single Pakistani day when given one date", () => {
    const d = new Date("2026-08-27T02:00:00.000Z");
    const { start, end } = pkDayRange(d);
    expect(start.toISOString()).toBe("2026-08-26T19:00:00.000Z");
    expect(end.toISOString()).toBe("2026-08-27T18:59:59.999Z");
  });

  it("spans an inclusive range of days", () => {
    const { start, end } = pkDayRange(
      new Date("2026-08-01T12:00:00.000Z"),
      new Date("2026-08-31T12:00:00.000Z"),
    );
    expect(start.toISOString()).toBe("2026-07-31T19:00:00.000Z");
    expect(end.toISOString()).toBe("2026-08-31T18:59:59.999Z");
  });

  it("covers exactly 24 hours for one day", () => {
    const { start, end } = pkDayRange(new Date("2026-08-27T02:00:00.000Z"));
    expect(end.getTime() - start.getTime()).toBe(24 * 60 * 60 * 1000 - 1);
  });
});

describe("formatPK", () => {
  it("formats in Pakistani time regardless of server timezone", () => {
    expect(formatPK(new Date("2026-08-27T20:00:00.000Z"))).toBe("28 Aug 2026");
  });
});
