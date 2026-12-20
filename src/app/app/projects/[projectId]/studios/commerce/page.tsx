import {
  type Discount,
  priceOrder,
  type Product,
  StockLedger,
} from "@/domain/commerce/commerce";
import {
  Check,
  field,
  Notice,
  Panel,
  primaryButton,
  StudioHeader,
} from "@/features/studios/studio-ui";
import { requireProjectOwner } from "@/server/auth/authorization";

const euro = (cents: number) =>
  new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(
    cents / 100,
  );
const str = (v: string | string[] | undefined, fallback: string) =>
  typeof v === "string" ? v : fallback;

export default async function CommercePage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { projectId } = await params;
  const query = await searchParams;
  const { project } = await requireProjectOwner(projectId);
  const productsText = str(
    query.products,
    "loaf | Sourdough loaf | 4.50 | 6 | 5\njam | Fig jam | 6.99 | 23 | 2",
  );
  const cartText = str(query.cart, "loaf x 3\njam x 1");
  const code = str(query.code, "WELCOME10");
  const percent = Number(str(query.percent, "10"));
  const amount = Number(str(query.amount, ""));
  const submitted = query.cart !== undefined;
  const products = new Map<string, Product>();
  const stock: Record<string, number> = {};
  const problems: string[] = [];
  for (const line of productsText.split(/\r?\n/).filter((l) => l.trim())) {
    const [sku, name, price, vat, qty] = line.split("|").map((p) => p.trim());
    const cents = Math.round(Number(price?.replace(",", ".")) * 100);
    if (!sku || !name || !Number.isFinite(cents) || cents < 0) {
      problems.push(`Could not read the product “${line}”.`);
      continue;
    }
    products.set(sku, {
      sku,
      name,
      priceCents: cents,
      vatRate: Math.max(0, Number(vat ?? 0)) / 100,
    });
    stock[sku] = Math.max(0, Math.floor(Number(qty ?? 0)));
  }
  const lines = cartText
    .split(/\r?\n/)
    .map((l) => /^\s*([\w-]+)\s*x\s*(\d+)\s*$/i.exec(l))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => ({ sku: m[1]!, quantity: Number(m[2]) }));
  const discount: Discount | undefined = code
    ? {
        code,
        ...(Number.isFinite(amount) && amount > 0
          ? { amountCents: Math.round(amount * 100) }
          : { percent: Math.min(100, Math.max(0, percent || 0)) }),
      }
    : undefined;
  let totals: ReturnType<typeof priceOrder> | null = null;
  let stockSteps: { label: string; stock: Record<string, number> }[] = [];
  let cancelledOnce = false;
  if (submitted && lines.length) {
    try {
      totals = priceOrder(products, lines, discount);
      const ledger = new StockLedger(stock);
      const snap = (label: string) => ({
        label,
        stock: Object.fromEntries(
          [...products.keys()].map((sku) => [sku, ledger.available(sku)]),
        ),
      });
      stockSteps = [snap("Before the order")];
      ledger.place("order-1", lines);
      stockSteps.push(snap("After placing the order"));
      ledger.cancel("order-1");
      cancelledOnce = !ledger.cancel("order-1");
      stockSteps.push(snap("After cancelling (twice)"));
    } catch (error) {
      problems.push(
        error instanceof Error
          ? error.message
          : "The order could not be priced.",
      );
    }
  }
  const restored =
    stockSteps.length === 3 &&
    JSON.stringify(stockSteps[0]!.stock) ===
      JSON.stringify(stockSteps[2]!.stock);
  return (
    <div className="max-w-5xl">
      <StudioHeader
        phases="32"
        projectId={projectId}
        projectName={project.name}
        title="Shop simulator"
      >
        A test order in whole cents: the discount is spread over the lines, VAT
        is charged on what is left, and cancelling returns the stock once.
        Nothing is charged or stored.
      </StudioHeader>
      <form className="mt-6 grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold sm:col-span-2">
          Products: sku | name | price € | VAT % | stock
          <textarea
            className={field}
            defaultValue={productsText}
            name="products"
            rows={3}
          />
        </label>
        <label className="text-sm font-semibold">
          Cart: sku x quantity
          <textarea
            className={field}
            defaultValue={cartText}
            name="cart"
            rows={3}
          />
        </label>
        <div className="grid grid-cols-3 gap-2">
          <label className="text-sm font-semibold">
            Code
            <input className={field} defaultValue={code} name="code" />
          </label>
          <label className="text-sm font-semibold">
            % off
            <input
              className={field}
              defaultValue={str(query.percent, "10")}
              name="percent"
              type="number"
            />
          </label>
          <label className="text-sm font-semibold">
            or € off
            <input
              className={field}
              defaultValue={str(query.amount, "")}
              name="amount"
              step="0.01"
              type="number"
            />
          </label>
        </div>
        <div className="sm:col-span-2">
          <button className={primaryButton}>Price, place and cancel</button>
        </div>
      </form>
      {problems.length ? (
        <Notice message={problems.join(" ")} tone="alert" />
      ) : null}
      {totals ? (
        <Panel title="Order">
          <table className="w-full text-sm">
            <thead className="text-secondary text-left">
              <tr>
                <th className="py-1">Item</th>
                <th>Qty</th>
                <th>Gross</th>
                <th>Discount</th>
                <th>Net</th>
                <th>VAT</th>
              </tr>
            </thead>
            <tbody>
              {totals.lines.map((line) => (
                <tr className="border-default border-t" key={line.sku}>
                  <td className="py-1">{products.get(line.sku)?.name}</td>
                  <td>{line.quantity}</td>
                  <td>{euro(line.grossCents)}</td>
                  <td>−{euro(line.discountCents)}</td>
                  <td>{euro(line.netCents)}</td>
                  <td>{euro(line.vatCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-sm">
            Subtotal {euro(totals.subtotalCents)} · discount −
            {euro(totals.discountCents)} · VAT {euro(totals.vatCents)} ·{" "}
            <strong>total {euro(totals.totalCents)}</strong>
          </p>
          <ul className="mt-3 space-y-1">
            <Check
              ok={
                totals.lines.reduce((s, l) => s + l.discountCents, 0) ===
                totals.discountCents
              }
            >
              The lines&apos; discounts add up to the order discount.
            </Check>
            <Check
              ok={
                totals.lines.reduce(
                  (s, l) => s + l.netCents + l.vatCents,
                  0,
                ) === totals.totalCents
              }
            >
              The lines add up to the total.
            </Check>
            <Check ok={restored}>Cancelling returned the stock exactly.</Check>
            <Check ok={cancelledOnce}>A second cancel changed nothing.</Check>
          </ul>
          <table className="mt-4 text-sm">
            <tbody>
              {stockSteps.map((step) => (
                <tr key={step.label}>
                  <th className="text-secondary pr-4 text-left font-normal">
                    {step.label}
                  </th>
                  <td>
                    {Object.entries(step.stock)
                      .map(([sku, n]) => `${sku}: ${n}`)
                      .join(" · ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      ) : null}
    </div>
  );
}
