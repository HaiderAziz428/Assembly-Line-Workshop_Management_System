import { describe, expect, it } from "vitest";

import {
  addDays,
  addMonths,
  daysBetween,
  eachDay,
  endOfMonth,
  endOfWeek,
  formatDayKey,
  percentChange,
  previousPeriod,
  resolvePeriod,
  startOfMonth,
  startOfWeek,
  todayPK,
} from "./periods";

describe("todayPK", () => {
  it("uses the Pakistani calendar day, not the UTC one", () => {
    // 22:30 UTC on 27 Aug is 03:30 on the 28th in Multan.
    expect(todayPK(new Date("2026-08-27T22:30:00Z"))).toBe("2026-08-28");
    // 18:59 UTC is still the 27th there (PK is UTC+5).
    expect(todayPK(new Date("2026-08-27T18:59:00Z"))).toBe("2026-08-27");
    // 19:00 UTC tips into the next day.
    expect(todayPK(new Date("2026-08-27T19:00:00Z"))).toBe("2026-08-28");
  });

  it("handles the start of a month", () => {
    expect(todayPK(new Date("2026-07-31T20:00:00Z"))).toBe("2026-08-01");
  });
});

describe("addDays", () => {
  it("moves forward and back", () => {
    expect(addDays("2026-08-27", 1)).toBe("2026-08-28");
    expect(addDays("2026-08-27", -1)).toBe("2026-08-26");
  });

  it("crosses month and year boundaries", () => {
    expect(addDays("2026-08-31", 1)).toBe("2026-09-01");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
  });

  it("handles a leap day", () => {
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
  });
});

describe("addMonths", () => {
  it("moves whole months", () => {
    expect(addMonths("2026-08-15", -1)).toBe("2026-07-15");
    expect(addMonths("2026-08-15", 1)).toBe("2026-09-15");
  });

  it("clamps rather than overflowing into the next month", () => {
    // 31 March minus a month is 28 February, not 3 March.
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
    expect(addMonths("2028-03-31", -1)).toBe("2028-02-29");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
  });
});

describe("weeks run Monday to Sunday", () => {
  it("finds the Monday", () => {
    // 27 Aug 2026 is a Thursday.
    expect(startOfWeek("2026-08-27")).toBe("2026-08-24");
    expect(endOfWeek("2026-08-27")).toBe("2026-08-30");
  });

  it("treats Monday as the start of its own week", () => {
    expect(startOfWeek("2026-08-24")).toBe("2026-08-24");
  });

  it("treats Sunday as the end of the week before, not the start", () => {
    // 30 Aug 2026 is a Sunday.
    expect(startOfWeek("2026-08-30")).toBe("2026-08-24");
    expect(endOfWeek("2026-08-30")).toBe("2026-08-30");
  });

  it("always spans seven days", () => {
    for (const d of ["2026-01-01", "2026-06-15", "2026-12-31"]) {
      expect(daysBetween(startOfWeek(d), endOfWeek(d))).toBe(6);
    }
  });
});

describe("months", () => {
  it("finds the first and last day", () => {
    expect(startOfMonth("2026-08-27")).toBe("2026-08-01");
    expect(endOfMonth("2026-08-27")).toBe("2026-08-31");
    expect(endOfMonth("2026-02-10")).toBe("2026-02-28");
    expect(endOfMonth("2028-02-10")).toBe("2028-02-29");
    expect(endOfMonth("2026-04-10")).toBe("2026-04-30");
  });
});

describe("eachDay", () => {
  it("is inclusive at both ends", () => {
    expect(eachDay("2026-08-27", "2026-08-29")).toEqual([
      "2026-08-27",
      "2026-08-28",
      "2026-08-29",
    ]);
  });

  it("returns a single day for a one-day range", () => {
    expect(eachDay("2026-08-27", "2026-08-27")).toEqual(["2026-08-27"]);
  });

  it("covers a whole month", () => {
    expect(eachDay("2026-08-01", "2026-08-31")).toHaveLength(31);
  });
});

describe("resolvePeriod", () => {
  const now = new Date("2026-08-27T09:00:00Z"); // Thursday, 14:00 in Multan

  it("today", () => {
    const p = resolvePeriod("today", undefined, now);
    expect([p.from, p.to]).toEqual(["2026-08-27", "2026-08-27"]);
  });

  it("this week runs Monday to Sunday", () => {
    const p = resolvePeriod("week", undefined, now);
    expect([p.from, p.to]).toEqual(["2026-08-24", "2026-08-30"]);
  });

  it("last week is the seven days before that", () => {
    const p = resolvePeriod("last_week", undefined, now);
    expect([p.from, p.to]).toEqual(["2026-08-17", "2026-08-23"]);
  });

  it("this month", () => {
    const p = resolvePeriod("month", undefined, now);
    expect([p.from, p.to]).toEqual(["2026-08-01", "2026-08-31"]);
  });

  it("last month", () => {
    const p = resolvePeriod("last_month", undefined, now);
    expect([p.from, p.to]).toEqual(["2026-07-01", "2026-07-31"]);
  });

  it("straightens a backwards custom range", () => {
    const p = resolvePeriod(
      "custom",
      { from: "2026-08-20", to: "2026-08-10" },
      now,
    );
    expect([p.from, p.to]).toEqual(["2026-08-10", "2026-08-20"]);
  });

  it("falls back to today for a malformed custom range", () => {
    const p = resolvePeriod("custom", { from: "nonsense" }, now);
    expect(p.from).toBe("2026-08-27");
  });
});

describe("previousPeriod", () => {
  const now = new Date("2026-08-27T09:00:00Z");

  it("a week compares against the week before", () => {
    const p = previousPeriod(resolvePeriod("week", undefined, now));
    expect([p.from, p.to]).toEqual(["2026-08-17", "2026-08-23"]);
  });

  it("a month compares against the previous calendar month, not 31 days back", () => {
    // Otherwise February is permanently "down" against a 31-day January.
    const p = previousPeriod(resolvePeriod("month", undefined, now));
    expect([p.from, p.to]).toEqual(["2026-07-01", "2026-07-31"]);
  });

  it("a short February compares fairly against January", () => {
    const feb = resolvePeriod("month", undefined, new Date("2026-02-15T09:00:00Z"));
    const prev = previousPeriod(feb);
    expect([prev.from, prev.to]).toEqual(["2026-01-01", "2026-01-31"]);
  });

  it("a single day compares against the day before", () => {
    const p = previousPeriod(resolvePeriod("today", undefined, now));
    expect([p.from, p.to]).toEqual(["2026-08-26", "2026-08-26"]);
  });
});

describe("percentChange", () => {
  it("computes a rise and a fall to one decimal", () => {
    expect(percentChange(112, 100)).toBe(12);
    expect(percentChange(90, 100)).toBe(-10);
    expect(percentChange(1000, 300)).toBe(233.3);
  });

  it("has no answer when there was nothing before", () => {
    expect(percentChange(500, 0)).toBeNull();
  });

  it("is zero for no change", () => {
    expect(percentChange(100, 100)).toBe(0);
  });
});

describe("formatDayKey", () => {
  it("reads as the Pakistani day it represents", () => {
    expect(formatDayKey("2026-08-27")).toBe("27 Aug");
    expect(formatDayKey("2026-01-01")).toBe("1 Jan");
  });
});
