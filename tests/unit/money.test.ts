// tests/unit/money.test.ts
import { describe, expect, it } from "vitest";
import { computeTotals, formatInvoiceNumber, formatMoney } from "@/lib/money";

describe("computeTotals", () => {
  it("sums integer cents with per-line tax", () => {
    const totals = computeTotals([
      {
        description: "Design",
        quantity: 2,
        unitPriceCents: 50_000,
        taxRateBps: 1000,
      },
      {
        description: "Hosting",
        quantity: 1,
        unitPriceCents: 1_999,
        taxRateBps: 0,
      },
    ]);
    expect(totals).toEqual({
      subtotalCents: 101_999,
      taxCents: 10_000,
      totalCents: 111_999,
    });
  });

  it("rounds fractional quantities to whole cents", () => {
    const totals = computeTotals([
      {
        description: "Hours",
        quantity: 1.25,
        unitPriceCents: 3_333,
        taxRateBps: 0,
      },
    ]);
    expect(Number.isInteger(totals.totalCents)).toBe(true);
    expect(totals.totalCents).toBe(4_166);
  });

  it("never produces float drift", () => {
    const lines = Array.from({ length: 10 }, () => ({
      description: "x",
      quantity: 1,
      unitPriceCents: 10,
      taxRateBps: 0,
    }));
    expect(computeTotals(lines).totalCents).toBe(100);
  });
});

describe("formatting", () => {
  it("formats money and invoice numbers", () => {
    expect(formatMoney(123_456, "USD")).toBe("$1,234.56");
    expect(formatInvoiceNumber(7)).toBe("INV-0007");
  });
});

describe("platform fee", () => {
  it("is 0.5% rounded to whole cents", async () => {
    const { platformFeeCents } = await import("@/lib/money");
    expect(platformFeeCents(100_000)).toBe(500);
    expect(platformFeeCents(999)).toBe(5);
    expect(platformFeeCents(0)).toBe(0);
  });
});
