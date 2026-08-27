import { describe, expect, it } from "vitest";

import { formatPKR, fromPaisa, sumPaisa, toPaisa } from "./money";

describe("toPaisa", () => {
  it("converts rupees to integer paisa", () => {
    expect(toPaisa(1250.5)).toBe(125050);
    expect(toPaisa(0)).toBe(0);
    expect(toPaisa(1)).toBe(100);
  });

  it("accepts a user-typed string with grouping and a currency prefix", () => {
    expect(toPaisa("1,250.50")).toBe(125050);
    expect(toPaisa(" Rs 1,250.50 ")).toBe(125050);
    expect(toPaisa("PKR 99")).toBe(9900);
  });

  it("rounds rather than truncating float error", () => {
    expect(toPaisa(0.07)).toBe(7);
    expect(toPaisa(19.99)).toBe(1999);
    expect(toPaisa("1234.565")).toBe(123457);
  });

  it("throws on junk", () => {
    expect(() => toPaisa("abc")).toThrow(TypeError);
  });
});

describe("formatPKR", () => {
  it("rounds for display while storage stays exact", () => {
    expect(formatPKR(125050)).toBe("Rs 1,251");
  });

  it("formats zero and large amounts", () => {
    expect(formatPKR(0)).toBe("Rs 0");
    expect(formatPKR(12345678)).toBe("Rs 123,457");
  });

  it("refuses a non-integer, which would mean a float crept in", () => {
    expect(() => formatPKR(1250.5)).toThrow(TypeError);
  });
});

describe("fromPaisa", () => {
  it("returns rupees for display or export", () => {
    expect(fromPaisa(125050)).toBe(1250.5);
  });
});

describe("sumPaisa", () => {
  it("sums exactly where floats would drift", () => {
    expect(sumPaisa([10, 20, 30])).toBe(60);
    expect(sumPaisa([])).toBe(0);
    // 0.1 + 0.2 in rupees is the classic float failure; in paisa it is not.
    expect(sumPaisa([toPaisa(0.1), toPaisa(0.2)])).toBe(toPaisa(0.3));
  });

  it("rejects a non-integer member", () => {
    expect(() => sumPaisa([1, 2.5])).toThrow(TypeError);
  });
});
