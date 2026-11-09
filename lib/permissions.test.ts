import { describe, expect, it } from "vitest";

import { homePathFor, isAdminOnlyPath, isAdminRole } from "./permissions";

describe("isAdminRole", () => {
  it("accepts only the owner", () => {
    expect(isAdminRole("owner")).toBe(true);
  });

  it("denies everything else, including a missing role", () => {
    for (const role of ["employee", "admin", "OWNER", "", null, undefined]) {
      expect(isAdminRole(role)).toBe(false);
    }
  });
});

describe("homePathFor", () => {
  it("sends each role to a page it can open", () => {
    expect(homePathFor("owner")).toBe("/dashboard");
    expect(homePathFor("employee")).toBe("/jobs");
    expect(isAdminOnlyPath(homePathFor("employee"))).toBe(false);
  });
});

describe("isAdminOnlyPath", () => {
  it("covers every money and administration screen", () => {
    for (const path of [
      "/dashboard",
      "/invoices",
      "/stock",
      "/stock/new",
      "/stock/alerts",
      "/expenses",
      "/expenses/new",
      "/reports",
      "/reports/export",
      "/settings",
      "/settings/export",
      "/staff",
    ]) {
      expect(isAdminOnlyPath(path)).toBe(true);
    }
  });

  it("leaves the shop-floor screens open", () => {
    for (const path of [
      "/jobs",
      "/jobs/new",
      "/customers",
      "/search",
      "/reminders",
      "/account",
      "/invoices/4b0c2c7e-5a0e-4c61-9d3a-1b1f2f6f8a11",
    ]) {
      expect(isAdminOnlyPath(path)).toBe(false);
    }
  });

  it("is not fooled by a path that merely starts the same way", () => {
    expect(isAdminOnlyPath("/stockroom")).toBe(false);
    expect(isAdminOnlyPath("/reports-old")).toBe(false);
  });
});
