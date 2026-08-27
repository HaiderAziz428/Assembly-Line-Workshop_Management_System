import { describe, expect, it } from "vitest";

import { toPaisa } from "./money";
import {
  compensatingDelta,
  jobMargin,
  quantityFromMovements,
  roundQty,
  shortfallWarning,
  stockLevel,
  stockValuePaisa,
  willGoNegative,
  type MarginLine,
} from "./stock";

describe("roundQty", () => {
  it("keeps two decimals", () => {
    expect(roundQty(2.5)).toBe(2.5);
    expect(roundQty(0.333)).toBe(0.33);
  });

  it("rounds a half up, despite the float representation", () => {
    // 1.005 is stored as 1.00499999…, so a naive Math.round takes it down.
    expect(roundQty(1.005)).toBe(1.01);
    expect(roundQty(1.015)).toBe(1.02);
    expect(roundQty(8.345)).toBe(8.35);
  });

  it("is symmetric for negatives", () => {
    expect(roundQty(-2.5)).toBe(-2.5);
    expect(roundQty(-0.333)).toBe(-0.33);
  });
});

describe("quantityFromMovements", () => {
  it("sums the ledger", () => {
    expect(quantityFromMovements([10, -2, -3])).toBe(5);
  });

  it("handles fractional litres without drift", () => {
    // 0.1 + 0.2 is the classic float failure.
    expect(quantityFromMovements([0.1, 0.2])).toBe(0.3);
    expect(quantityFromMovements([4, -0.5, -0.5, -0.5, -0.5])).toBe(2);
  });

  it("is zero for an empty ledger", () => {
    expect(quantityFromMovements([])).toBe(0);
  });

  it("can land below zero", () => {
    expect(quantityFromMovements([2, -5])).toBe(-3);
  });
});

describe("stockLevel", () => {
  it("flags a negative shelf", () => {
    expect(stockLevel(-1, 5)).toBe("negative");
  });

  it("flags at or below the reorder level", () => {
    expect(stockLevel(5, 5)).toBe("low");
    expect(stockLevel(3, 5)).toBe("low");
    expect(stockLevel(0, 0)).toBe("low");
  });

  it("is fine above it", () => {
    expect(stockLevel(6, 5)).toBe("ok");
  });
});

describe("willGoNegative", () => {
  it("sees a shortfall", () => {
    expect(willGoNegative(2, 3)).toBe(true);
    expect(willGoNegative(0, 1)).toBe(true);
  });

  it("allows taking exactly what is there", () => {
    expect(willGoNegative(3, 3)).toBe(false);
  });

  it("handles fractions", () => {
    expect(willGoNegative(2.5, 2.5)).toBe(false);
    expect(willGoNegative(2.5, 2.6)).toBe(true);
  });
});

describe("shortfallWarning", () => {
  it("warns rather than blocking, and says what the count becomes", () => {
    const w = shortfallWarning("Oil filter", 2, 3);
    expect(w).toContain("Only 2");
    expect(w).toContain("-1");
    expect(w).toMatch(/reconcil/i);
  });

  it("says nothing when there is enough", () => {
    expect(shortfallWarning("Oil filter", 5, 3)).toBeNull();
  });
});

describe("compensatingDelta", () => {
  it("writes the difference rather than editing the original", () => {
    // Used 2, corrected to 3 — one more leaves the shelf.
    expect(compensatingDelta(2, 3)).toBe(-1);
    // Used 3, corrected to 1 — two come back.
    expect(compensatingDelta(3, 1)).toBe(2);
  });

  it("writes nothing when the quantity did not change", () => {
    expect(compensatingDelta(2, 2)).toBeNull();
  });

  it("handles fractional corrections", () => {
    expect(compensatingDelta(2.5, 3)).toBe(-0.5);
  });

  it("a full return is the negative of what went out", () => {
    expect(compensatingDelta(4, 0)).toBe(4);
  });
});

describe("jobMargin", () => {
  const line = (p: Partial<MarginLine>): MarginLine => ({
    kind: "part",
    qty: 1,
    costPaisa: null,
    lineTotalPaisa: 0,
    ...p,
  });

  it("is revenue minus parts cost", () => {
    const m = jobMargin([
      line({ kind: "labour", lineTotalPaisa: toPaisa(2000) }),
      line({ costPaisa: toPaisa(600), lineTotalPaisa: toPaisa(850) }),
    ]);
    expect(m.revenuePaisa).toBe(toPaisa(2850));
    expect(m.partsCostPaisa).toBe(toPaisa(600));
    expect(m.grossMarginPaisa).toBe(toPaisa(2250));
  });

  it("ignores labour cost entirely — there is no hourly rate here", () => {
    const m = jobMargin([
      line({ kind: "labour", costPaisa: toPaisa(9999), lineTotalPaisa: toPaisa(1000) }),
    ]);
    expect(m.partsCostPaisa).toBe(0);
    expect(m.grossMarginPaisa).toBe(toPaisa(1000));
  });

  it("multiplies cost by quantity", () => {
    const m = jobMargin([
      line({ qty: 4, costPaisa: toPaisa(500), lineTotalPaisa: toPaisa(2800) }),
    ]);
    expect(m.partsCostPaisa).toBe(toPaisa(2000));
    expect(m.grossMarginPaisa).toBe(toPaisa(800));
  });

  it("handles a fractional quantity to a whole paisa", () => {
    const m = jobMargin([
      line({ qty: 2.5, costPaisa: toPaisa("1250.50"), lineTotalPaisa: toPaisa(4000) }),
    ]);
    expect(Number.isInteger(m.partsCostPaisa)).toBe(true);
    expect(m.partsCostPaisa).toBe(Math.round(toPaisa("1250.50") * 2.5));
  });

  it("mixes stock and market parts", () => {
    const m = jobMargin([
      line({ kind: "labour", lineTotalPaisa: toPaisa(1500) }),
      // from stock
      line({ costPaisa: toPaisa(600), lineTotalPaisa: toPaisa(850) }),
      // from the market
      line({ costPaisa: toPaisa(3400), lineTotalPaisa: toPaisa(4500) }),
    ]);
    expect(m.revenuePaisa).toBe(toPaisa(6850));
    expect(m.partsCostPaisa).toBe(toPaisa(4000));
    expect(m.grossMarginPaisa).toBe(toPaisa(2850));
  });

  it("reports a percentage to one decimal", () => {
    const m = jobMargin([
      line({ costPaisa: toPaisa(600), lineTotalPaisa: toPaisa(1000) }),
    ]);
    expect(m.marginPercent).toBe(40);
  });

  it("has no percentage when there is no revenue", () => {
    expect(jobMargin([]).marginPercent).toBeNull();
  });

  it("counts parts with no cost, because the margin flatters them", () => {
    const m = jobMargin([
      line({ costPaisa: null, lineTotalPaisa: toPaisa(1000) }),
      line({ costPaisa: toPaisa(200), lineTotalPaisa: toPaisa(500) }),
    ]);
    expect(m.partsWithoutCost).toBe(1);
    // The unpriced part contributes zero cost, so margin reads high.
    expect(m.partsCostPaisa).toBe(toPaisa(200));
  });

  it("can be negative when a part was sold below cost", () => {
    const m = jobMargin([
      line({ costPaisa: toPaisa(1000), lineTotalPaisa: toPaisa(800) }),
    ]);
    expect(m.grossMarginPaisa).toBe(toPaisa(-200));
    expect(m.marginPercent).toBe(-25);
  });

  it("keeps every figure a whole number of paisa", () => {
    const m = jobMargin([
      line({ qty: 0.33, costPaisa: 12345, lineTotalPaisa: 6789 }),
      line({ kind: "labour", lineTotalPaisa: 111 }),
    ]);
    for (const v of [m.revenuePaisa, m.partsCostPaisa, m.grossMarginPaisa]) {
      expect(Number.isInteger(v)).toBe(true);
    }
  });
});

describe("stockValuePaisa", () => {
  it("values the shelf at last cost", () => {
    expect(
      stockValuePaisa([
        { qtyOnHand: 4, lastCostPaisa: toPaisa(600) },
        { qtyOnHand: 2, lastCostPaisa: toPaisa(1500) },
      ]),
    ).toBe(toPaisa(5400));
  });

  it("counts an item with no known cost as nothing", () => {
    expect(stockValuePaisa([{ qtyOnHand: 10, lastCostPaisa: null }])).toBe(0);
  });

  it("does not let a negative shelf reduce the total", () => {
    expect(
      stockValuePaisa([
        { qtyOnHand: -5, lastCostPaisa: toPaisa(600) },
        { qtyOnHand: 2, lastCostPaisa: toPaisa(600) },
      ]),
    ).toBe(toPaisa(1200));
  });
});
