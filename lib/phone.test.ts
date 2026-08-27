import { describe, expect, it } from "vitest";

import {
  formatPhone,
  formatReg,
  isValidPKMobile,
  normalisePhone,
  normaliseReg,
  toWhatsAppNumber,
} from "./phone";

describe("normalisePhone", () => {
  it("collapses every way a Pakistani mobile gets typed", () => {
    expect(normalisePhone("0322-418 8020")).toBe("923224188020");
    expect(normalisePhone("03224188020")).toBe("923224188020");
    expect(normalisePhone("+92 322 4188020")).toBe("923224188020");
    expect(normalisePhone("923224188020")).toBe("923224188020");
    expect(normalisePhone("+92-322-418-8020")).toBe("923224188020");
  });

  it("leaves an unrecognised shape as digits", () => {
    expect(normalisePhone("1234")).toBe("1234");
  });
});

describe("formatPhone", () => {
  it("renders the number the way its owner reads it", () => {
    expect(formatPhone("923224188020")).toBe("0322-4188020");
    expect(formatPhone("+92 322 4188020")).toBe("0322-4188020");
  });

  it("returns the raw input when it is not a full number", () => {
    expect(formatPhone("1234")).toBe("1234");
  });
});

describe("toWhatsAppNumber", () => {
  it("produces the form wa.me expects", () => {
    expect(toWhatsAppNumber("0322-418 8020")).toBe("923224188020");
  });
});

describe("isValidPKMobile", () => {
  it("accepts a real mobile and rejects the rest", () => {
    expect(isValidPKMobile("0322-4188020")).toBe(true);
    expect(isValidPKMobile("+923224188020")).toBe(true);
    expect(isValidPKMobile("061-4567890")).toBe(false);
    expect(isValidPKMobile("0322-41880")).toBe(false);
  });
});

describe("normaliseReg", () => {
  it("collapses spacing and punctuation", () => {
    expect(normaliseReg("mna 1234")).toBe("MNA1234");
    expect(normaliseReg("MNA-1234")).toBe("MNA1234");
    expect(normaliseReg("MNA1234")).toBe("MNA1234");
  });
});

describe("formatReg", () => {
  it("renders the plate with its hyphen", () => {
    expect(formatReg("mna 1234")).toBe("MNA-1234");
  });
});
