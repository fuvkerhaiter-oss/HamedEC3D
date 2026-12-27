/** What the assistant can do for a brand in its shop dashboard. Always on the signed-in renter's own shop. */
import { z } from "zod";
import { CURRENCY_EXPONENT, formatMoney } from "../../money";
import { shopLabel } from "../../rentals/service";
import { checkPaymentLink, linkHost } from "../../tenants/payment-links";
import { addTracking, listShopOrders, markOrdered, orderProfit } from "../../tenants/checkout/orders";
import { orderName, STATUS_LABEL } from "../../tenants/checkout/rules";
import { checkoutAllowed } from "../../tenants/checkout/setup";
import { profitOf } from "../../tenants/profit";
import { SupplierInput } from "../../tenants/schema";
import { createProduct, currentLease, getOwnProduct, listProducts, MAX_PRODUCTS, openBlocker, paidUntil, setProductStatus, setStorefrontOpen, setSupplier, TenantError, tenantStats, type TenantProductRow, updateProduct } from "../../tenants/service";
import { chartOf } from "../chart";
import { defineTool, ToolProblem, type AgentTool, type ToolContext } from "../tool";
import { RESEARCH_TOOLS } from "./research";
import { MIND_TOOLS } from "./mind";
import { contactTeamTool, noteGapTool, searchHelpTool, showLinksTool } from "./shared";

const id = z.string().regex(/^[0-9a-f-]{36}$/).describe("From my_products");
const price = z.string().regex(/^\d{1,6}(\.\d{1,2})?$/).describe("Like 24.90");
const cents = (p: string) => {
  const [whole, frac = ""] = p.split(".");
  return Number(whole) * 10 ** CURRENCY_EXPONENT.EUR + Number(frac.padEnd(2, "0"));
};

function mine(ctx: ToolContext) {
  if (!ctx.shop) throw new ToolProblem("No shop on this account.");
  return ctx.shop;
}
async function own(ctx: ToolContext, productId: string): Promise<TenantProductRow> {
  const p = await getOwnProduct(ctx.db, mine(ctx).tenant.id, productId);
  if (!p) throw new ToolProblem("That product isn't in this shop. Use my_products for the ids.");
  return p;
}
/** The service's own messages ("Your shop holds up to 48 products…") are fine to pass on. */
async function said<T>(run: Promise<T>): Promise<T> {
  return run.catch((e) => {
    throw e instanceof TenantError ? new ToolProblem(e.message) : e;
  });
}
const link = (ctx: ToolContext, v: string): string => {
  const c = checkPaymentLink(v, [new URL(ctx.siteUrl).hostname]);
  if (!c.ok) throw new ToolProblem(`Payment link: ${c.error}`);
  return c.url;
};
const view = (p: TenantProductRow, fallback: string | null) => ({
  id: p.id, title: p.title, price: formatMoney({ amount: p.price, currency: p.currency }), currency: p.currency, on_shelves: p.status === "published" && !p.hidden_by_admin,
  ...(p.hidden_by_admin ? { hidden_by_wego_shiiip: p.hidden_reason ?? true } : {}), photo: !!p.image_path, pays_on: linkHost(p.payment_url ?? fallback), views: p.views, buy_clicks: p.buy_clicks, supplier: linkHost(p.supplier_url ?? null),
  ...(typeof p.supplier_cost === "number" ? { supplier_cost: formatMoney({ amount: p.supplier_cost, currency: p.currency }), profit_per_sale: `${formatMoney({ amount: profitOf(p.price, p.supplier_cost)!.amount, currency: p.currency })} (${profitOf(p.price, p.supplier_cost)!.percent}%), before payment fees, taxes and ads` } : {}),
});

const myShop = defineTool({
  name: "my_shop",
  description: "The state of the renter's shop: open or closed, rent, sign, what is missing, and visits and Buy clicks of the last 30 days.",
  input: z.strictObject({}),
  doing: "Looking at your shop",
  async run(_i, ctx) {
    const { tenant: t, leases } = mine(ctx);
    const [stats, products] = await Promise.all([tenantStats(ctx.db, t.id, ctx.now), listProducts(ctx.db, t.id)]);
    const lease = currentLease(leases, ctx.now);
    const until = lease && paidUntil(leases, lease.shop_id, ctx.now);
    const shown = products.filter((p) => p.status === "published");
    const missing = [
      !t.logo_path && "logo (/seller/shop)", !t.tagline && "tagline (/seller/shop)", !shown.length && "a published product",
      shown.some((p) => !p.image_path) && `photos for: ${shown.filter((p) => !p.image_path).map((p) => p.title).slice(0, 8).join(", ")}`,
      !t.default_payment_url && shown.some((p) => !p.payment_url) && `payment links for: ${shown.filter((p) => !p.payment_url).map((p) => p.title).slice(0, 8).join(", ")}`,
    ].filter(Boolean);
    const [first, second] = [stats.daily.slice(0, 15), stats.daily.slice(15)].map((d) => d.reduce((s, x) => ({ views: s.views + x.views, clicks: s.clicks + x.clicks }), { views: 0, clicks: 0 }));
    const checkout = await checkoutAllowed(ctx.db);
    const todo = checkout ? (await listShopOrders(ctx.db, t.id, "todo")).length : 0;
    return {
      ...(checkout ? { orders_to_send: todo } : {}),
      brand: t.brand_name, tagline: t.tagline, about: t.about, shop: lease ? shopLabel(lease.shop_id) : null, link: lease ? `/store?shop=${lease.shop_id}` : null,
      open: !!lease && t.storefront_open && !t.suspended, cannot_open_because: openBlocker(!!lease, t.suspended, stats.published), sign: lease?.display_approved ? "approved" : "name waiting for approval by WEGO SHIIIP",
      rent_paid_until: until ? until.toISOString().slice(0, 10) : null, products: { on_shelves: stats.published, drafts: stats.drafts, most: MAX_PRODUCTS }, missing,
      last_30_days: { product_views: stats.views30, buy_clicks: stats.clicks30, first_half: first, second_half: second, best: stats.top.map((p) => ({ title: p.title, views: p.views, clicks: p.clicks })) },
      note: checkout ? "Products with checkout switched on are sold here (/seller/checkout, /seller/orders); the others on the brand's own payment page, where WEGO SHIIIP sees Buy clicks but not sales." : "Sales happen on the brand's own payment page, so WEGO SHIIIP sees Buy clicks but not sales.",
    };
  },
});

const myNumbers = defineTool({
  name: "show_my_numbers",
  description: "A chart of the renter's own numbers of the last 30 days: views or Buy clicks per day, or their best products.",
  input: z.strictObject({ what: z.enum(["views", "buy_clicks", "best_products"]) }),
  doing: "Drawing your numbers",
  atMost: 3,
  async run({ what }, ctx) {
    const s = await tenantStats(ctx.db, mine(ctx).tenant.id, ctx.now);
    const chart = chartOf({
      ...(what === "best_products" ? { title: "Your products by views", type: "bar" as const, points: s.top.map((p) => ({ label: p.title, value: p.views })).sort((a, b) => b.value - a.value) }
        : { title: what === "views" ? "Product views per day" : "Buy clicks per day", type: "line" as const, points: s.daily.map((d) => ({ label: d.day, value: what === "views" ? d.views : d.clicks })) }),
      unit: "count", source: "Your shop, last 30 days",
    });
    if (chart) ctx.show({ kind: "chart", chart });
    return { views: s.views30, buy_clicks: s.clicks30, best: s.top.map((p) => ({ title: p.title, views: p.views, clicks: p.clicks })), note: chart ? "The chart is on screen. Say what it means and one thing to do next." : "Nothing to draw yet: nobody has looked at the products in these 30 days. Say what would bring the first visitors." };
  },
});

const myProducts = defineTool({
  name: "my_products",
  description: "All products of the renter's shop with id, price, state, photo, payment link and visits.",
  input: z.strictObject({}),
  doing: "Going through your products",
  async run(_i, ctx) {
    const { tenant } = mine(ctx);
    return { products: (await listProducts(ctx.db, tenant.id)).map((p) => view(p, tenant.default_payment_url)), most: MAX_PRODUCTS };
  },
});

const readProduct = defineTool({
  name: "read_product",
  description: "One product with its full description and payment link.",
  input: z.strictObject({ id }),
  doing: "Reading your product",
  async run(i, ctx) {
    const p = await own(ctx, i.id);
    return { ...view(p, mine(ctx).tenant.default_payment_url), description: p.description, payment_link: p.payment_url };
  },
});

const draftProduct = defineTool({
  name: "create_draft_product",
  description: "Save a new product as a draft (shoppers don't see it yet). Then they add its photo on the product page, which opens from the button this shows.",
  input: z.strictObject({ title: z.string().trim().min(2).max(80), description: z.string().trim().max(1000), price, currency: z.enum(["EUR", "USD"]), payment_link: z.string().max(600).optional() }),
  doing: "Writing your new product",
  async run(i, ctx) {
    const row = await said(createProduct(ctx.db, mine(ctx).tenant.id, { title: i.title, description: i.description || null, price: cents(i.price), currency: i.currency, paymentUrl: i.payment_link ? link(ctx, i.payment_link) : null, publish: false }));
    ctx.show({ kind: "links", items: [{ label: `Add a photo: ${i.title}`.slice(0, 40), href: `/seller/products/${row.id}` }] });
    ctx.emit({ t: "refresh" });
    return { saved_as_draft: view(row, mine(ctx).tenant.default_payment_url) };
  },
});

const editProduct = defineTool({
  name: "edit_product",
  description: "Change the name, description, price or payment link of a product. Give only what changes. On the shelves it waits for the renter's button; a draft changes at once.",
  input: z.strictObject({ id, title: z.string().trim().min(2).max(80).optional(), description: z.string().trim().max(1000).optional(), price: price.optional(), payment_link: z.string().max(600).optional() }),
  doing: "Preparing the change",
  async confirm(i, ctx) {
    const p = await own(ctx, i.id);
    const lines = [
      i.title !== undefined && i.title !== p.title && `Name: ${p.title} → ${i.title}`,
      i.price !== undefined && cents(i.price) !== p.price && `Price: ${formatMoney({ amount: p.price, currency: p.currency })} → ${formatMoney({ amount: cents(i.price), currency: p.currency })}`,
      i.payment_link !== undefined && link(ctx, i.payment_link) !== p.payment_url && `Payment link: ${link(ctx, i.payment_link)}`,
      i.description !== undefined && i.description !== (p.description ?? "") && `New description: ${i.description || "(empty)"}`,
    ].filter((l): l is string => !!l);
    if (!lines.length) throw new ToolProblem("Nothing would change.");
    return p.status === "published" ? { title: `Change “${p.title}”?`, lines, button: "Change it" } : null;
  },
  async run(i, ctx) {
    const p = await own(ctx, i.id);
    const row = await said(updateProduct(ctx.db, p.tenant_id, p.id, {
      title: i.title ?? p.title, description: i.description === undefined ? p.description : i.description || null, price: i.price === undefined ? p.price : cents(i.price), currency: p.currency,
      paymentUrl: i.payment_link === undefined ? p.payment_url : link(ctx, i.payment_link), publish: p.status === "published",
    }));
    ctx.emit({ t: "refresh" });
    return { changed: view(row, mine(ctx).tenant.default_payment_url) };
  },
});

const publishProducts = defineTool({
  name: "publish_products",
  description: "Put products on the shelves for shoppers, or take them off (they stay as drafts). Waits for the renter's button.",
  input: z.strictObject({ ids: z.array(id).min(1).max(48), publish: z.boolean() }),
  doing: "Preparing your shelves",
  async confirm(i, ctx) {
    const products = await Promise.all(i.ids.map((x) => own(ctx, x)));
    const n = products.length;
    return {
      title: i.publish ? `Put ${n} product${n === 1 ? "" : "s"} on your shelves?` : `Take ${n} product${n === 1 ? "" : "s"} off your shelves?`,
      lines: products.map((p) => `${p.title}, ${formatMoney({ amount: p.price, currency: p.currency })}${i.publish && !p.image_path ? " (no photo yet)" : ""}`), button: i.publish ? "Put on shelves" : "Take off",
    };
  },
  async run(i, ctx) {
    for (const x of i.ids) await said(setProductStatus(ctx.db, mine(ctx).tenant.id, x, i.publish));
    ctx.emit({ t: "refresh" });
    return i.publish ? "On the shelves. It can take a minute to show in the 3D store." : "Taken off the shelves.";
  },
});

const openShop = defineTool({
  name: "open_or_close_shop",
  description: "Open the renter's shop to shoppers, or close it. Waits for the renter's button.",
  input: z.strictObject({ open: z.boolean() }),
  doing: "Going to your shop door",
  async confirm(i, ctx) {
    const { tenant, leases } = mine(ctx);
    if (tenant.storefront_open === i.open) throw new ToolProblem(`The shop is already ${i.open ? "open" : "closed"}.`);
    const stats = await tenantStats(ctx.db, tenant.id, ctx.now);
    const blocker = i.open ? openBlocker(!!currentLease(leases, ctx.now), tenant.suspended, stats.published) : null;
    return { title: i.open ? "Open your shop to shoppers?" : "Close your shop to shoppers?", lines: [i.open ? `${stats.published} products on the shelves.` : "Nobody can walk in until you open it again.", ...(blocker ? [blocker] : [])], button: i.open ? "Open my shop" : "Close my shop" };
  },
  async run(i, ctx) {
    await setStorefrontOpen(ctx.db, mine(ctx).tenant.id, i.open);
    ctx.emit({ t: "refresh" });
    return i.open ? "Open." : "Closed.";
  },
});

const supplierDetails = defineTool({
  name: "set_supplier",
  description: "Keep where the renter orders a product and what it costs them (shipping included), so they see their profit. Private: shoppers never see it. Give only what changes.",
  input: z.strictObject({ id, supplier_link: z.string().max(600).optional(), cost: price.optional().describe("In the product's currency, like 3.80"), note: z.string().trim().max(300).optional() }),
  doing: "Noting your supplier",
  async run(i, ctx) {
    const p = await own(ctx, i.id);
    const s = SupplierInput.safeParse({ supplierUrl: i.supplier_link ?? p.supplier_url ?? "", supplierCost: i.cost ?? "", supplierNote: i.note ?? p.supplier_note ?? "" });
    if (!s.success) throw new ToolProblem(`Supplier link: ${s.error.issues[0]!.message}`);
    await said(setSupplier(ctx.db, p.tenant_id, p.id, { ...s.data, supplierCost: i.cost === undefined ? (p.supplier_cost ?? null) : cents(i.cost) }));
    ctx.emit({ t: "refresh" });
    return { saved: view(await own(ctx, p.id), mine(ctx).tenant.default_payment_url) };
  },
});

async function order(ctx: ToolContext, number: number) {
  const o = (await listShopOrders(ctx.db, mine(ctx).tenant.id, "all", 500)).find((x) => Number(x.number) === number);
  if (!o) throw new ToolProblem("This order isn't in this shop. Use shop_orders.");
  return o;
}
const orderNumber = z.number().int().positive().describe("Without S-, e.g. 1001");

const shopOrders = defineTool({
  name: "shop_orders",
  description: "Orders shoppers paid in this shop: what to buy from the supplier, what is on its way, and the profit. Names and addresses are only on the order's page (link in the result).",
  input: z.strictObject({ which: z.enum(["todo", "ordered", "shipped", "done", "all"]).describe("todo = paid, not ordered from the supplier yet") }),
  doing: "Opening your orders",
  async run({ which }, ctx) {
    if (!(await checkoutAllowed(ctx.db))) return { orders: [], note: "Checkout inside rented shops isn't switched on by WEGO SHIIIP. Orders are where the renter's own payment page keeps them." };
    const orders = await listShopOrders(ctx.db, mine(ctx).tenant.id, which, 30);
    const m = (amount: number, currency: "EUR" | "USD") => formatMoney({ amount, currency });
    return {
      orders: orders.map((o) => {
        const profit = orderProfit(o, o.items);
        return {
          number: Number(o.number), status: STATUS_LABEL[o.status], paid_on: o.paid_at?.toISOString().slice(0, 10), total: m(o.total, o.currency), goes_to: [o.ship_to?.city, o.country].filter(Boolean).join(", "), page: `/seller/orders/${o.id}`,
          items: o.items.map((x) => ({ product: x.title, choice: x.option_label, quantity: x.quantity, order_it_at: x.supplier_url, note: x.supplier_note })), profit: profit === null ? "a supplier cost is missing" : m(profit, o.currency),
          tracking: o.tracking_number ? `${o.carrier} ${o.tracking_number}` : null, ...(o.is_test ? { test_order: true } : {}), ...(o.review ? { needs_attention: o.review } : {}),
        };
      }),
    };
  },
});

const orderedAtSupplier = defineTool({
  name: "mark_order_as_ordered",
  description: "Note that the renter has bought an order from their supplier. You can't buy it for them. Waits for the renter's button.",
  input: z.strictObject({ number: orderNumber, supplier_order_number: z.string().trim().max(120).optional() }),
  doing: "Preparing the note",
  async confirm(i, ctx) {
    const o = await order(ctx, i.number);
    if (o.status !== "paid") throw new ToolProblem(`Order ${orderName(i.number)} is already: ${STATUS_LABEL[o.status]}.`);
    return { title: `Did you order ${orderName(i.number)} from your supplier?`, lines: [...o.items.map((x) => `${x.quantity} × ${x.title}${x.option_label ? ` (${x.option_label})` : ""}`), ...(i.supplier_order_number ? [`Supplier's order number: ${i.supplier_order_number}`] : [])], button: "Yes, ordered" };
  },
  async run(i, ctx) {
    await said(markOrdered(ctx.db, mine(ctx).tenant.id, (await order(ctx, i.number)).id, i.supplier_order_number || null));
    ctx.emit({ t: "refresh" });
    return "Noted.";
  },
});

const trackingTool = defineTool({
  name: "add_tracking",
  description: "Add the parcel's tracking number to an order. The shopper gets an email about it, so it waits for the renter's button.",
  input: z.strictObject({ number: orderNumber, carrier: z.string().trim().min(2).max(60), tracking_number: z.string().trim().min(4).max(80).regex(/^[A-Za-z0-9 -]+$/), tracking_link: z.string().max(600).regex(/^https:\/\/[^\s@]+$/).optional() }),
  doing: "Preparing the tracking",
  async confirm(i, ctx) {
    const o = await order(ctx, i.number);
    if (!["paid", "ordered", "shipped"].includes(o.status)) throw new ToolProblem(`Order ${orderName(i.number)} is already: ${STATUS_LABEL[o.status]}.`);
    return { title: `Send the tracking of ${orderName(i.number)} to the shopper?`, lines: [`${i.carrier}: ${i.tracking_number}`, ...(i.tracking_link ? [i.tracking_link] : []), "They get an email that it is on its way."], button: "Send it" };
  },
  async run(i, ctx) {
    await said(addTracking(ctx.db, mine(ctx).tenant.id, (await order(ctx, i.number)).id, { carrier: i.carrier, number: i.tracking_number, url: i.tracking_link ?? null }));
    ctx.emit({ t: "refresh" });
    return "Added. The shopper gets an email.";
  },
});

export const RENTER_TOOLS: readonly AgentTool[] = [myShop, myNumbers, ...RESEARCH_TOOLS, myProducts, readProduct, draftProduct, editProduct, publishProducts, openShop, supplierDetails, shopOrders, orderedAtSupplier, trackingTool, ...MIND_TOOLS, searchHelpTool, showLinksTool, contactTeamTool, noteGapTool];
