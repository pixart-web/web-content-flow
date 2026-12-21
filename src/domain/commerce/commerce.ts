// Fase 32 (Commerce Studio): a simulated shop order in integer cents.
// Discounts are applied once, taxes on the discounted amount, and stock is
// reserved on order and returned on cancellation. Nothing is charged.

export type Product = Readonly<{
  sku: string;
  name: string;
  priceCents: number;
  vatRate: number;
}>;
export type Discount = Readonly<{
  code: string;
  percent?: number;
  amountCents?: number;
  minSubtotalCents?: number;
}>;
export type OrderLine = Readonly<{ sku: string; quantity: number }>;

export type OrderTotals = Readonly<{
  lines: readonly {
    sku: string;
    quantity: number;
    unitCents: number;
    grossCents: number;
    discountCents: number;
    netCents: number;
    vatCents: number;
  }[];
  subtotalCents: number;
  discountCents: number;
  vatCents: number;
  totalCents: number;
}>;

export function priceOrder(
  products: ReadonlyMap<string, Product>,
  lines: readonly OrderLine[],
  discount?: Discount,
): OrderTotals {
  const priced = lines.map((line) => {
    const product = products.get(line.sku);
    if (!product) throw new Error(`Unknown product ${line.sku}.`);
    if (!Number.isInteger(line.quantity) || line.quantity < 1)
      throw new Error("Quantities are whole numbers from 1.");
    return { line, product, gross: product.priceCents * line.quantity };
  });
  const subtotal = priced.reduce((sum, p) => sum + p.gross, 0);
  let discountTotal = 0;
  if (discount && subtotal >= (discount.minSubtotalCents ?? 0))
    discountTotal = Math.min(
      subtotal,
      Math.round(
        discount.percent
          ? (subtotal * discount.percent) / 100
          : (discount.amountCents ?? 0),
      ),
    );
  // Spread the discount over the lines (largest remainder), so lines add up.
  const shares = priced.map((p) =>
    subtotal ? (discountTotal * p.gross) / subtotal : 0,
  );
  const floors = shares.map(Math.floor);
  let rest = discountTotal - floors.reduce((a, b) => a + b, 0);
  shares
    .map((s, i) => [s - floors[i]!, i] as const)
    .sort((a, b) => b[0] - a[0])
    .forEach(([, i]) => {
      if (rest > 0) {
        floors[i]! += 1;
        rest -= 1;
      }
    });
  const out = priced.map((p, i) => {
    const net = p.gross - floors[i]!;
    return {
      sku: p.line.sku,
      quantity: p.line.quantity,
      unitCents: p.product.priceCents,
      grossCents: p.gross,
      discountCents: floors[i]!,
      netCents: net,
      vatCents: Math.round(net * p.product.vatRate),
    };
  });
  const vat = out.reduce((s, l) => s + l.vatCents, 0);
  const net = out.reduce((s, l) => s + l.netCents, 0);
  return {
    lines: out,
    subtotalCents: subtotal,
    discountCents: discountTotal,
    vatCents: vat,
    totalCents: net + vat,
  };
}

export class StockLedger {
  private readonly stock = new Map<string, number>();
  private readonly orders = new Map<
    string,
    { lines: readonly OrderLine[]; status: "placed" | "cancelled" }
  >();
  constructor(initial: Record<string, number>) {
    for (const [sku, n] of Object.entries(initial)) this.stock.set(sku, n);
  }
  available(sku: string) {
    return this.stock.get(sku) ?? 0;
  }
  place(orderId: string, lines: readonly OrderLine[]) {
    if (this.orders.has(orderId)) return false;
    for (const line of lines)
      if (this.available(line.sku) < line.quantity)
        throw new Error(`Not enough ${line.sku} in stock.`);
    for (const line of lines)
      this.stock.set(line.sku, this.available(line.sku) - line.quantity);
    this.orders.set(orderId, { lines, status: "placed" });
    return true;
  }
  // Cancelling twice returns the stock once.
  cancel(orderId: string) {
    const order = this.orders.get(orderId);
    if (!order || order.status === "cancelled") return false;
    for (const line of order.lines)
      this.stock.set(line.sku, this.available(line.sku) + line.quantity);
    order.status = "cancelled";
    return true;
  }
}
