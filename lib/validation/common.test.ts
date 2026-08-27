import { describe, expect, it } from "vitest";

import { moneySchema, phoneSchema, regSchema } from "./common";

describe("moneySchema", () => {
  it("takes what a person types and outputs integer paisa", () => {
    expect(moneySchema.parse("1,250.50")).toBe(125050);
    expect(moneySchema.parse("1250")).toBe(125000);
    expect(moneySchema.parse(19.99)).toBe(1999);
    expect(moneySchema.parse("Rs 500")).toBe(50000);
    expect(moneySchema.parse("0")).toBe(0);
  });

  it("rejects negatives and junk", () => {
    expect(moneySchema.safeParse("-1").success).toBe(false);
    expect(moneySchema.safeParse(-5).success).toBe(false);
    expect(moneySchema.safeParse("abc").success).toBe(false);
    expect(moneySchema.safeParse("").success).toBe(false);
  });
});

describe("phoneSchema", () => {
  it("normalises on the way in", () => {
    expect(phoneSchema.parse("0322-418 8020")).toBe("923224188020");
    expect(phoneSchema.parse("+92 322 4188020")).toBe("923224188020");
  });

  it("rejects a landline or a truncated number", () => {
    expect(phoneSchema.safeParse("061-4567890").success).toBe(false);
    expect(phoneSchema.safeParse("0322-41").success).toBe(false);
  });
});

describe("regSchema", () => {
  it("normalises a plate", () => {
    expect(regSchema.parse("mna 1234")).toBe("MNA1234");
    expect(regSchema.parse(" MNA-1234 ")).toBe("MNA1234");
  });

  it("rejects an implausible plate", () => {
    expect(regSchema.safeParse("A").success).toBe(false);
    expect(regSchema.safeParse("").success).toBe(false);
  });
});
