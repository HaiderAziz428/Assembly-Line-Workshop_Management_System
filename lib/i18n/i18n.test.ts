import { isValidElement, type ReactElement } from "react";
import { describe, expect, it } from "vitest";

import { createTranslate, dirFor, parseLocale } from "./config";
import { rich } from "./rich";
import { ur } from "./ur";

describe("parseLocale", () => {
  it("accepts only Urdu, and defaults everything else to English", () => {
    expect(parseLocale("ur")).toBe("ur");
    for (const value of ["en", "UR", "fr", "", null, undefined, "<script>"]) {
      expect(parseLocale(value)).toBe("en");
    }
  });
});

describe("dirFor", () => {
  it("is right-to-left for Urdu only", () => {
    expect(dirFor("ur")).toBe("rtl");
    expect(dirFor("en")).toBe("ltr");
  });
});

describe("createTranslate", () => {
  const t = createTranslate({ Edit: "ترمیم", "Edit {0}": "{0} میں ترمیم" });

  it("translates a known string", () => {
    expect(t("Edit")).toBe("ترمیم");
  });

  it("falls back to the English text when there is no entry", () => {
    expect(t("Not in the dictionary")).toBe("Not in the dictionary");
  });

  it("lets the translation move the placeholder", () => {
    expect(t("Edit {0}", "MNA-1234")).toBe("MNA-1234 میں ترمیم");
  });

  it("is plain English with no dictionary", () => {
    expect(createTranslate(null)("Edit {0}", "Car")).toBe("Edit Car");
  });

  it("treats a missing argument as empty", () => {
    expect(createTranslate(null)("A{0}B", null)).toBe("AB");
  });

  it("keeps the placeholder when no arguments are given, for rich()", () => {
    expect(t("Edit {0}")).toBe("{0} میں ترمیم");
  });
});

describe("rich", () => {
  it("puts the element where the translation puts it", () => {
    const out = rich("{0} سے کچھ نہیں ملا", "X") as ReactElement<{
      children: unknown[];
    }>;
    expect(isValidElement(out)).toBe(true);
    expect(out.props.children).toEqual(["", "X", " سے کچھ نہیں ملا"]);
  });
});

describe("the Urdu dictionary", () => {
  it("has no blank translations", () => {
    for (const [english, urdu] of Object.entries(ur)) {
      expect(urdu.trim(), english).not.toBe("");
    }
  });
});
