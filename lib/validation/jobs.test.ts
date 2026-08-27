import { describe, expect, it } from "vitest";

import { jobItemSchema, updateJobItemSchema } from "./jobs";

const JOB = "00000000-0000-4000-8000-000000000001";
const ID = "00000000-0000-4000-8000-000000000002";

const labour = {
  jobCardId: JOB,
  kind: "labour",
  description: "Engine oil change",
  qty: "1",
  unitPricePaisa: "800",
};

const stockPart = {
  jobCardId: JOB,
  kind: "part",
  partSource: "stock",
  description: "Oil filter",
  qty: "1",
  unitPricePaisa: "850",
};

const marketPart = {
  ...stockPart,
  partSource: "market",
  vendor: "Al-Rehman Auto Parts",
  costPaisa: "600",
};

describe("jobItemSchema", () => {
  it("accepts labour with no source", () => {
    const r = jobItemSchema.safeParse(labour);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.partSource).toBeUndefined();
  });

  it("requires a part to say where it came from", () => {
    const { partSource, ...withoutSource } = stockPart;
    void partSource;
    expect(jobItemSchema.safeParse(withoutSource).success).toBe(false);
  });

  it("accepts a stock part without vendor or cost — the shelf has both", () => {
    expect(jobItemSchema.safeParse(stockPart).success).toBe(true);
  });

  it("accepts a market part with vendor and cost", () => {
    const r = jobItemSchema.safeParse(marketPart);
    expect(r.success).toBe(true);
    if (r.success && r.data.kind === "part") {
      expect(r.data.vendor).toBe("Al-Rehman Auto Parts");
    }
  });

  it("refuses a market part with no vendor", () => {
    const { vendor, ...noVendor } = marketPart;
    void vendor;
    const r = jobItemSchema.safeParse(noVendor);
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues.some((i) => i.path.includes("vendor"))).toBe(true);
    }
  });

  it("refuses a market part with a blank vendor", () => {
    expect(jobItemSchema.safeParse({ ...marketPart, vendor: "   " }).success).toBe(
      false,
    );
  });

  it("refuses a market part with no cost", () => {
    const { costPaisa, ...noCost } = marketPart;
    void costPaisa;
    const r = jobItemSchema.safeParse(noCost);
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues.some((i) => i.path.includes("costPaisa"))).toBe(true);
    }
  });

  it("still lets labour skip cost entirely", () => {
    expect(jobItemSchema.safeParse(labour).success).toBe(true);
  });
});

describe("updateJobItemSchema", () => {
  it("takes an id and applies the same market rules", () => {
    expect(updateJobItemSchema.safeParse({ ...marketPart, id: ID }).success).toBe(
      true,
    );

    const { vendor, ...noVendor } = marketPart;
    void vendor;
    expect(updateJobItemSchema.safeParse({ ...noVendor, id: ID }).success).toBe(
      false,
    );
  });

  it("rejects a missing id", () => {
    expect(updateJobItemSchema.safeParse(marketPart).success).toBe(false);
  });
});
