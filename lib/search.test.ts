import { describe, expect, it } from "vitest";

import { classifyQuery, escapeLike, resultHrefs, emptyResults } from "./search";

describe("classifyQuery", () => {
  it("treats anything with 7+ digits as a phone number", () => {
    for (const q of ["03224188020", "+92 322 4188020", "0322-418 8020"]) {
      const c = classifyQuery(q);
      expect(c.kinds).toContain("phone");
      expect(c.phone).toBe("923224188020");
    }
  });

  it("treats letters mixed with digits as a registration", () => {
    for (const q of ["MNA-1234", "mna 1234", "mna1234"]) {
      const c = classifyQuery(q);
      expect(c.kinds).toContain("registration");
      expect(c.registration).toBe("MNA1234");
    }
  });

  it("always keeps the text branch, so a name can never dead-end", () => {
    expect(classifyQuery("ali raza").kinds).toEqual(["text"]);
    expect(classifyQuery("MNA-1234").kinds).toContain("text");
    expect(classifyQuery("03224188020").kinds).toContain("text");
  });

  it("runs both phone and registration branches when a query could be either", () => {
    // A long numeric plate is ambiguous; both branches run rather than guessing.
    const c = classifyQuery("MNA12345678");
    expect(c.kinds).toContain("phone");
    expect(c.kinds).toContain("registration");
  });

  it("does not call a plain name a registration", () => {
    expect(classifyQuery("Ali").kinds).not.toContain("registration");
    expect(classifyQuery("Muhammad Usman").kinds).not.toContain("registration");
  });

  it("does not call a bare short number a registration", () => {
    expect(classifyQuery("1234").kinds).not.toContain("registration");
  });

  it("rejects an over-long string as a registration", () => {
    expect(classifyQuery("ABC123456789012").kinds).not.toContain("registration");
  });

  it("looks for a partial number anywhere in a phone", () => {
    expect(classifyQuery("4188020").phoneFragment).toBe("4188020");
    expect(classifyQuery("0322-418").phoneFragment).toBe("322418");
    expect(classifyQuery("+92 322").phoneFragment).toBe("92322");
  });

  it("does not treat a few digits or a name as a phone fragment", () => {
    expect(classifyQuery("123").phoneFragment).toBe("");
    expect(classifyQuery("Ali Raza").phoneFragment).toBe("");
    expect(classifyQuery("MNA-1234").phoneFragment).toBe("");
  });

  it("completes a phone typed without its zero or with 00", () => {
    expect(classifyQuery("3224188020").phone).toBe("923224188020");
    expect(classifyQuery("00923224188020").phone).toBe("923224188020");
  });

  it("keeps plate digits searchable on their own", () => {
    expect(classifyQuery("1234").registration).toBe("1234");
    expect(classifyQuery("mna").registration).toBe("MNA");
  });

  it("splits words so they can match in any order", () => {
    expect(classifyQuery("  raza    corolla ").tokens).toEqual(["raza", "corolla"]);
  });

  it("caps the number of words", () => {
    expect(classifyQuery("a b c d e f g h i j").tokens).toHaveLength(6);
  });

  it("only guesses at typos for words of three letters or more", () => {
    expect(classifyQuery("corola").fuzzy).toBe(true);
    expect(classifyQuery("al").fuzzy).toBe(false);
    expect(classifyQuery("12345").fuzzy).toBe(false);
    expect(classifyQuery("MNA-1234").fuzzy).toBe(false);
  });

  it("removes characters Postgres would reject", () => {
    expect(classifyQuery("ali\u0000raza").text).toBe("ali raza");
  });

  it("survives empty and symbol-only input", () => {
    for (const q of ["", "   ", "%%", "___", "'; drop table users;--"]) {
      expect(() => classifyQuery(q)).not.toThrow();
    }
    expect(classifyQuery("%%").phoneFragment).toBe("");
  });

  it("trims surrounding whitespace", () => {
    expect(classifyQuery("  mna 1234  ").registration).toBe("MNA1234");
  });
});

describe("escapeLike", () => {
  it("makes wildcards literal", () => {
    expect(escapeLike("100%")).toBe("100\\%");
    expect(escapeLike("a_b")).toBe("a\\_b");
    expect(escapeLike("back\\slash")).toBe("back\\\\slash");
  });

  it("leaves ordinary text alone", () => {
    expect(escapeLike("MNA-1234")).toBe("MNA-1234");
  });
});

describe("resultHrefs", () => {
  it("is empty for no results", () => {
    expect(resultHrefs(emptyResults("x"))).toEqual([]);
  });

  it("follows the order the list displays", () => {
    const hrefs = resultHrefs({
      ...emptyResults("x"),
      invoices: [{ id: "i", invoiceNo: "", status: "", vehicleReg: "", customerName: "" }],
      customers: [{ id: "c", name: "", phone: "", vehicleCount: 0 }],
      jobs: [{ id: "j", jobNo: "", status: "", registration: "", customerName: "" }],
      vehicles: [{ id: "v", registration: "", make: "", model: "", year: null, ownerId: "", ownerName: "", ownerPhone: "" }],
    });
    expect(hrefs).toEqual(["/vehicles/v", "/customers/c", "/jobs/j", "/invoices/i"]);
  });
});
