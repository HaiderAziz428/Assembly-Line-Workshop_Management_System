import { describe, expect, it } from "vitest";

import { classifyQuery } from "./search";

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

  it("trims surrounding whitespace", () => {
    expect(classifyQuery("  mna 1234  ").registration).toBe("MNA1234");
  });
});
