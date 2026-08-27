import { describe, expect, it } from "vitest";

import { JOB_STATUSES } from "@/lib/db/schema";
import {
  canTransition,
  elapsedLabel,
  formatJobNo,
  isOverdue,
  lineTotalPaisa,
  nextStatuses,
  requiresReason,
  transitionError,
} from "./jobs";

describe("canTransition", () => {
  it("follows the lifecycle forward", () => {
    expect(canTransition("received", "in_progress")).toBe(true);
    expect(canTransition("in_progress", "awaiting_parts")).toBe(true);
    expect(canTransition("in_progress", "ready")).toBe(true);
    expect(canTransition("ready", "delivered")).toBe(true);
  });

  it("lets awaiting_parts go back to in_progress", () => {
    expect(canTransition("awaiting_parts", "in_progress")).toBe(true);
  });

  it("lets ready drop back when something else is found", () => {
    expect(canTransition("ready", "in_progress")).toBe(true);
  });

  it("refuses to reopen a delivered job", () => {
    expect(canTransition("delivered", "in_progress")).toBe(false);
    expect(canTransition("delivered", "ready")).toBe(false);
    expect(canTransition("delivered", "cancelled")).toBe(false);
  });

  it("treats cancelled as terminal too", () => {
    for (const to of JOB_STATUSES) {
      expect(canTransition("cancelled", to)).toBe(false);
    }
  });

  it("allows cancelling from any live status", () => {
    for (const from of ["received", "in_progress", "awaiting_parts", "ready"] as const) {
      expect(canTransition(from, "cancelled")).toBe(true);
    }
  });

  it("never lets a job skip straight to delivered", () => {
    expect(canTransition("received", "delivered")).toBe(false);
    expect(canTransition("in_progress", "delivered")).toBe(false);
    expect(canTransition("awaiting_parts", "delivered")).toBe(false);
  });

  it("treats a no-op as not a transition", () => {
    for (const s of JOB_STATUSES) expect(canTransition(s, s)).toBe(false);
  });

  it("nextStatuses agrees with canTransition for every pair", () => {
    for (const from of JOB_STATUSES) {
      for (const to of JOB_STATUSES) {
        expect(nextStatuses(from).includes(to)).toBe(canTransition(from, to));
      }
    }
  });
});

describe("transitionError", () => {
  it("says nothing when the move is allowed", () => {
    expect(transitionError("received", "in_progress")).toBeNull();
  });

  it("explains a delivered job in the counter's words", () => {
    expect(transitionError("delivered", "in_progress")).toMatch(/new job card/i);
  });

  it("explains an ordinary illegal move", () => {
    expect(transitionError("received", "delivered")).toMatch(/cannot go from/i);
  });
});

describe("requiresReason", () => {
  it("is true only for cancellation", () => {
    expect(requiresReason("cancelled")).toBe(true);
    expect(requiresReason("delivered")).toBe(false);
  });
});

describe("lineTotalPaisa", () => {
  it("multiplies quantity by unit price", () => {
    expect(lineTotalPaisa({ qty: 1, unitPricePaisa: 250000 })).toBe(250000);
    expect(lineTotalPaisa({ qty: 4, unitPricePaisa: 125000 })).toBe(500000);
  });

  it("handles fractional quantities exactly", () => {
    // half an hour of labour at Rs 1,000/hour
    expect(lineTotalPaisa({ qty: 0.5, unitPricePaisa: 100000 })).toBe(50000);
    // 2.5 litres of oil at Rs 1,250.50/litre
    expect(lineTotalPaisa({ qty: 2.5, unitPricePaisa: 125050 })).toBe(312625);
  });

  it("subtracts the discount", () => {
    expect(
      lineTotalPaisa({ qty: 2, unitPricePaisa: 100000, discountPaisa: 25000 }),
    ).toBe(175000);
  });

  it("never returns a negative line", () => {
    expect(
      lineTotalPaisa({ qty: 1, unitPricePaisa: 10000, discountPaisa: 999999 }),
    ).toBe(0);
  });

  it("rejects a non-integer price, which would mean a float crept in", () => {
    expect(() => lineTotalPaisa({ qty: 1, unitPricePaisa: 100.5 })).toThrow(
      TypeError,
    );
    expect(() =>
      lineTotalPaisa({ qty: 1, unitPricePaisa: 100, discountPaisa: 0.5 }),
    ).toThrow(TypeError);
  });

  it("always returns a whole number of paisa", () => {
    for (const qty of [0.33, 1.11, 2.75, 7.07]) {
      const total = lineTotalPaisa({ qty, unitPricePaisa: 99999 });
      expect(Number.isInteger(total)).toBe(true);
    }
  });
});

describe("isOverdue", () => {
  const now = new Date("2026-08-27T12:00:00Z");
  const past = new Date("2026-08-26T12:00:00Z");
  const future = new Date("2026-08-28T12:00:00Z");

  it("flags work promised in the past and not finished", () => {
    expect(isOverdue(past, "received", now)).toBe(true);
    expect(isOverdue(past, "in_progress", now)).toBe(true);
    expect(isOverdue(past, "awaiting_parts", now)).toBe(true);
  });

  it("does not flag work that is ready or gone", () => {
    expect(isOverdue(past, "ready", now)).toBe(false);
    expect(isOverdue(past, "delivered", now)).toBe(false);
    expect(isOverdue(past, "cancelled", now)).toBe(false);
  });

  it("does not flag work still within its promise", () => {
    expect(isOverdue(future, "in_progress", now)).toBe(false);
  });

  it("does not flag a job with no promised date", () => {
    expect(isOverdue(null, "in_progress", now)).toBe(false);
  });
});

describe("elapsedLabel", () => {
  const now = new Date("2026-08-27T12:00:00Z");

  it("reads in the largest sensible unit", () => {
    expect(elapsedLabel(new Date("2026-08-27T11:40:00Z"), now)).toBe("20m");
    expect(elapsedLabel(new Date("2026-08-27T08:00:00Z"), now)).toBe("4h");
    expect(elapsedLabel(new Date("2026-08-24T12:00:00Z"), now)).toBe("3d");
  });

  it("never reads negative for a clock skew", () => {
    expect(elapsedLabel(new Date("2026-08-27T13:00:00Z"), now)).toBe("0m");
  });
});

describe("formatJobNo", () => {
  it("pads to four digits", () => {
    expect(formatJobNo(2026, 1)).toBe("JC-2026-0001");
    expect(formatJobNo(2026, 41)).toBe("JC-2026-0041");
    expect(formatJobNo(2026, 9999)).toBe("JC-2026-9999");
  });

  it("does not truncate past four digits", () => {
    expect(formatJobNo(2026, 10000)).toBe("JC-2026-10000");
  });
});
