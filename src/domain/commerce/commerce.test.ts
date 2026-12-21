import { describe, expect, it } from "vitest";

import { priceOrder, StockLedger } from "./commerce";

const products = new Map([
  [
    "loaf",
    { sku: "loaf", name: "Sourdough loaf", priceCents: 450, vatRate: 0.06 },
  ],
  ["jam", { sku: "jam", name: "Fig jam", priceCents: 699, vatRate: 0.23 }],
]);

describe("commerce studio (fase 32)", () => {
  it("prices an order with a discount and the totals add up", () => {
    const totals = priceOrder(
      products,
      [
        { sku: "loaf", quantity: 3 },
        { sku: "jam", quantity: 1 },
      ],
      { code: "WELCOME10", percent: 10 },
    );
    expect(totals.subtotalCents).toBe(2049);
    expect(totals.discountCents).toBe(205);
    expect(totals.lines.reduce((s, l) => s + l.discountCents, 0)).toBe(205);
    expect(totals.lines.map((l) => l.netCents)).toEqual([1215, 629]);
    expect(totals.vatCents).toBe(73 + 145);
    expect(totals.totalCents).toBe(1844 + 218);
    expect(
      priceOrder(products, [{ sku: "loaf", quantity: 1 }], {
        code: "BIG",
        amountCents: 500,
        minSubtotalCents: 1000,
      }).discountCents,
    ).toBe(0);
    expect(
      priceOrder(products, [{ sku: "loaf", quantity: 1 }], {
        code: "ALL",
        amountCents: 9999,
      }).totalCents,
    ).toBe(0);
  });

  it("returns the stock once when an order is cancelled", () => {
    const ledger = new StockLedger({ loaf: 5, jam: 2 });
    const lines = [
      { sku: "loaf", quantity: 3 },
      { sku: "jam", quantity: 1 },
    ];
    expect(ledger.place("o1", lines)).toBe(true);
    expect(ledger.place("o1", lines)).toBe(false);
    expect([ledger.available("loaf"), ledger.available("jam")]).toEqual([2, 1]);
    expect(() => ledger.place("o2", [{ sku: "loaf", quantity: 3 }])).toThrow(
      "Not enough loaf",
    );
    expect([ledger.available("loaf"), ledger.available("jam")]).toEqual([2, 1]);
    expect(ledger.cancel("o1")).toBe(true);
    expect(ledger.cancel("o1")).toBe(false);
    expect([ledger.available("loaf"), ledger.available("jam")]).toEqual([5, 2]);
  });
});
