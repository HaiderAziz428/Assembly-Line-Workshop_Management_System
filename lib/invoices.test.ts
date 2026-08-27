import { describe, expect, it } from "vitest";

import {
  balancePaisa,
  deriveStatus,
  formatInvoiceNo,
  generatePublicToken,
  invoiceTotals,
  paymentRefusal,
  PUBLIC_TOKEN_LENGTH,
  whatsappMessage,
} from "./invoices";
import { toPaisa } from "./money";

describe("formatInvoiceNo", () => {
  it("pads to four digits", () => {
    expect(formatInvoiceNo(2026, 1)).toBe("INV-2026-0001");
    expect(formatInvoiceNo(2026, 41)).toBe("INV-2026-0041");
  });
});

describe("generatePublicToken", () => {
  it("is 32 url-safe characters", () => {
    for (let i = 0; i < 20; i++) {
      const token = generatePublicToken();
      expect(token).toHaveLength(PUBLIC_TOKEN_LENGTH);
      expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    }
  });

  it("does not repeat", () => {
    const tokens = new Set(Array.from({ length: 500 }, generatePublicToken));
    expect(tokens.size).toBe(500);
  });

  it("is not sequential — consecutive tokens share no prefix", () => {
    const a = generatePublicToken();
    const b = generatePublicToken();
    expect(a.slice(0, 8)).not.toBe(b.slice(0, 8));
  });
});

describe("deriveStatus", () => {
  it("is unpaid when nothing has come in", () => {
    expect(deriveStatus({ totalPaisa: 800000, paidPaisa: 0 })).toBe("unpaid");
  });

  it("is partial once some money arrives", () => {
    expect(deriveStatus({ totalPaisa: 800000, paidPaisa: 500000 })).toBe("partial");
    expect(deriveStatus({ totalPaisa: 800000, paidPaisa: 1 })).toBe("partial");
  });

  it("is paid when the total is covered", () => {
    expect(deriveStatus({ totalPaisa: 800000, paidPaisa: 800000 })).toBe("paid");
    expect(deriveStatus({ totalPaisa: 800000, paidPaisa: 900000 })).toBe("paid");
  });

  it("is void regardless of payments once voided", () => {
    const voidedAt = new Date();
    expect(deriveStatus({ totalPaisa: 800000, paidPaisa: 0, voidedAt })).toBe("void");
    expect(deriveStatus({ totalPaisa: 800000, paidPaisa: 800000, voidedAt })).toBe("void");
  });

  it("treats a zero-total invoice as settled", () => {
    expect(deriveStatus({ totalPaisa: 0, paidPaisa: 0 })).toBe("paid");
  });
});

describe("balancePaisa", () => {
  it("is what remains", () => {
    expect(balancePaisa({ totalPaisa: 800000, paidPaisa: 500000 })).toBe(300000);
  });

  it("never goes negative", () => {
    expect(balancePaisa({ totalPaisa: 800000, paidPaisa: 900000 })).toBe(0);
  });

  it("is zero on a voided invoice", () => {
    expect(
      balancePaisa({ totalPaisa: 800000, paidPaisa: 0, voidedAt: new Date() }),
    ).toBe(0);
  });
});

describe("invoiceTotals", () => {
  it("sums the lines", () => {
    const t = invoiceTotals({ lineTotalsPaisa: [250000, 85000, 510000] });
    expect(t.subtotalPaisa).toBe(845000);
    expect(t.totalPaisa).toBe(845000);
  });

  it("applies an invoice-level discount", () => {
    const t = invoiceTotals({
      lineTotalsPaisa: [845000],
      discountPaisa: 45000,
    });
    expect(t.discountPaisa).toBe(45000);
    expect(t.totalPaisa).toBe(800000);
  });

  it("caps a discount at the subtotal rather than going negative", () => {
    const t = invoiceTotals({ lineTotalsPaisa: [100000], discountPaisa: 999999 });
    expect(t.discountPaisa).toBe(100000);
    expect(t.totalPaisa).toBe(0);
  });

  it("taxes after the discount, not before", () => {
    const t = invoiceTotals({
      lineTotalsPaisa: [100000],
      discountPaisa: 20000,
      taxPercent: 10,
    });
    // 10% of 80,000, not of 100,000.
    expect(t.taxPaisa).toBe(8000);
    expect(t.totalPaisa).toBe(88000);
  });

  it("defaults tax to nothing", () => {
    expect(invoiceTotals({ lineTotalsPaisa: [100000] }).taxPaisa).toBe(0);
  });

  it("keeps every figure a whole number of paisa", () => {
    const t = invoiceTotals({
      lineTotalsPaisa: [toPaisa("1250.50"), toPaisa("333.33")],
      discountPaisa: toPaisa("100.10"),
      taxPercent: 17,
    });
    for (const v of Object.values(t)) expect(Number.isInteger(v)).toBe(true);
  });

  it("rejects a float sneaking into a line", () => {
    expect(() => invoiceTotals({ lineTotalsPaisa: [100.5] })).toThrow(TypeError);
    expect(() =>
      invoiceTotals({ lineTotalsPaisa: [100], discountPaisa: 0.5 }),
    ).toThrow(TypeError);
  });

  it("matches the worked example from the brief", () => {
    // Rs 8,450 of lines, Rs 450 discount, Rs 8,000 total.
    const t = invoiceTotals({
      lineTotalsPaisa: [toPaisa(2500), toPaisa(850), toPaisa(5100)],
      discountPaisa: toPaisa(450),
    });
    expect(t.subtotalPaisa).toBe(toPaisa(8450));
    expect(t.totalPaisa).toBe(toPaisa(8000));
  });
});

describe("paymentRefusal", () => {
  const base = { balancePaisa: 300000, voided: false };

  it("accepts a payment within the balance", () => {
    expect(paymentRefusal({ ...base, amountPaisa: 300000 })).toBeNull();
    expect(paymentRefusal({ ...base, amountPaisa: 1 })).toBeNull();
  });

  it("refuses more than the balance", () => {
    expect(paymentRefusal({ ...base, amountPaisa: 300001 })).toMatch(/balance/i);
  });

  it("refuses zero and negative", () => {
    expect(paymentRefusal({ ...base, amountPaisa: 0 })).toMatch(/more than zero/i);
    expect(paymentRefusal({ ...base, amountPaisa: -100 })).toMatch(/more than zero/i);
  });

  it("refuses a float", () => {
    expect(paymentRefusal({ ...base, amountPaisa: 100.5 })).toMatch(/valid amount/i);
  });

  it("refuses payment on a settled invoice", () => {
    expect(
      paymentRefusal({ amountPaisa: 100, balancePaisa: 0, voided: false }),
    ).toMatch(/already paid/i);
  });

  it("refuses payment on a voided invoice", () => {
    expect(
      paymentRefusal({ amountPaisa: 100, balancePaisa: 300000, voided: true }),
    ).toMatch(/voided/i);
  });
});

describe("the brief's payment walkthrough", () => {
  it("Rs 8,000 invoice, Rs 5,000 in → partial, Rs 3,000 owed", () => {
    const totalPaisa = toPaisa(8000);
    const paidPaisa = toPaisa(5000);
    expect(deriveStatus({ totalPaisa, paidPaisa })).toBe("partial");
    expect(balancePaisa({ totalPaisa, paidPaisa })).toBe(toPaisa(3000));
  });

  it("a further Rs 3,000 → paid, nothing owed", () => {
    const totalPaisa = toPaisa(8000);
    const paidPaisa = toPaisa(5000) + toPaisa(3000);
    expect(deriveStatus({ totalPaisa, paidPaisa })).toBe("paid");
    expect(balancePaisa({ totalPaisa, paidPaisa })).toBe(0);
  });

  it("the second payment cannot exceed what is left", () => {
    const balance = toPaisa(3000);
    expect(paymentRefusal({ amountPaisa: toPaisa(3000), balancePaisa: balance, voided: false })).toBeNull();
    expect(paymentRefusal({ amountPaisa: toPaisa(3001), balancePaisa: balance, voided: false })).not.toBeNull();
  });
});

describe("whatsappMessage", () => {
  const base = {
    invoiceNo: "INV-2026-0041",
    vehicleReg: "MNA-1234",
    vehicleDesc: "Toyota Corolla 2015",
    publicUrl: "https://example.test/api/invoice/abc",
    workshopName: "Assembly Line",
    workshopPhone: "0322 4188020",
  };

  it("carries the numbers the customer needs", () => {
    const msg = whatsappMessage({
      ...base,
      totalPaisa: toPaisa(8000),
      paidPaisa: toPaisa(5000),
    });
    expect(msg).toContain("INV-2026-0041");
    expect(msg).toContain("MNA-1234");
    expect(msg).toContain("Rs 8,000");
    expect(msg).toContain("Rs 5,000");
    expect(msg).toContain("Rs 3,000");
    expect(msg).toContain(base.publicUrl);
  });

  it("omits paid and balance lines when nothing has been paid", () => {
    const msg = whatsappMessage({ ...base, totalPaisa: toPaisa(8000), paidPaisa: 0 });
    expect(msg).not.toContain("Paid:");
    expect(msg).toContain("Total:");
  });

  it("omits the balance line once settled", () => {
    const msg = whatsappMessage({
      ...base,
      totalPaisa: toPaisa(8000),
      paidPaisa: toPaisa(8000),
    });
    expect(msg).not.toContain("Balance:");
  });
});
