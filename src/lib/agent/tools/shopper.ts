/** What the assistant can do for visitors of the store. */
import { z } from "zod";
import { withdrawUrl, orderUrl } from "../../checkout/order-link";
import { listCustomerOrders } from "../../checkout/order-history";
import { getCustomerOrder, STATUS_LABEL } from "../../checkout/order-view";
import { checkoutUnavailableReason } from "../../checkout/service";
import { MAX_LINE_QUANTITY, priceCart } from "../../cart/pricing";
import { fromPrice, queryCatalog } from "../../catalog/query";
import { getProductReviews } from "../../catalog/reviews";
import { getCatalog, getCatalogReader } from "../../catalog/source";
import { withoutHiddenSamples } from "../../catalog/samples";
import { priceIn, stockStatus, type Product } from "../../catalog/types";
import { clubStatus, loadProgram } from "../../club/service";
import { loadShippingZones } from "../../admin/services/shipping";
import { MARKETS, marketForCountry, type MarketId } from "../../markets";
import { formatMoney } from "../../money";
import { loadPublicShops } from "../../rentals/public";
import { quoteShipping } from "../../shipping/quote";
import { GUIDE_PLACES, type GuidePlace } from "../../store-guide";
import type { ProductCard } from "../events";
import { defineTool, ToolProblem, type AgentTool } from "../tool";
import { popularSlugs } from "../popular";
import { MIND_TOOLS } from "./mind";
import { searchWebTool, showChartTool } from "./research";
import { contactTeamTool, noteGapTool, rentalInfoTool, searchHelpTool, showLinksTool } from "./shared";

const slug = z.string().regex(/^[a-z0-9-]{1,120}$/);
const plain = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)}…` : s);

async function shelf(): Promise<{ products: Product[]; categories: Awaited<ReturnType<typeof getCatalog>>["categories"] }> {
  const c = await getCatalog();
  return { categories: c.categories, products: withoutHiddenSamples(c.products).filter((p) => p.status === "published") };
}

function priceText(p: Product, market: MarketId): string | null {
  const m = fromPrice(p, market);
  if (!m) return null;
  const prices = new Set(p.variants.map((v) => priceIn(v, MARKETS[market].currency)?.amount).filter((n) => n !== undefined));
  return `${prices.size > 1 ? "from " : ""}${formatMoney(m)}`;
}
const inStore = (p: Product) => p.variants.length > 0 && !p.shelf?.hiddenInStore;
const soldOut = (p: Product) => p.variants.every((v) => v.stockQuantity <= 0);

const cardOf = (p: Product, market: MarketId): ProductCard => ({
  slug: p.slug, name: p.name, imageUrl: p.imageUrl, price: priceText(p, market), soldOut: soldOut(p), inStore: inStore(p), variantId: p.variants.length === 1 ? p.variants[0]!.id : null,
});

const searchProducts = defineTool({
  name: "search_products",
  description: "Search the store's own products. Every word must match, so use one or two simple English words (\"dog bed\", \"brush\") and try others if nothing comes up. Without words it lists a department.",
  input: z.strictObject({
    words: z.string().max(80).optional(),
    department: slug.optional().describe("Slug from a previous result"),
    max_price: z.number().positive().max(100_000).optional().describe("In the visitor's currency, e.g. 25"),
    in_stock_only: z.boolean().optional(),
    sort: z.enum(["relevance", "price-asc", "price-desc"]).optional(),
  }),
  doing: "Looking through our products",
  atMost: 5,
  async run(i, ctx) {
    const [data, popular] = await Promise.all([shelf(), popularSlugs()]);
    const r = queryCatalog(data, { q: i.words ?? "", category: i.department ?? null, market: ctx.market, min: null, max: i.max_price ? i.max_price.toFixed(2) : null, inStock: i.in_stock_only ?? false, options: [], sort: i.sort ?? "relevance" });
    const dept = new Map(data.categories.map((c) => [c.id, c.name]));
    const line = (p: (typeof r.products)[number]) => (ctx.found.set(p.slug, cardOf(p, ctx.market)), { slug: p.slug, name: p.name, price: priceText(p, ctx.market), department: dept.get(p.categoryId), about: plain(p.description, 160), choices: p.variants.length, sold_out: soldOut(p), ...(popular.includes(p.slug) ? { popular_right_now: true } : {}) });
    if (!r.products.length) {
      const every = queryCatalog(data, { q: "", category: null, market: ctx.market, min: null, max: null, inStock: false, options: [], sort: "relevance" });
      // A small shop: seeing all of it at once is better than guessing words again and again.
      if (every.products.length <= 20) return { found: 0, note: "Nothing matches. Below is EVERYTHING the store sells, so don't search again: offer what fits, or say honestly that we don't have it.", whole_store: every.products.map(line) };
      return { found: 0, note: "Nothing matches. Try one other word, or list a department. After that, say honestly that you didn't find it.", departments: every.categories.filter((c) => c.count > 0).map((c) => ({ slug: c.slug, name: c.name, products: c.count })) };
    }
    const all = data.products.length;
    return {
      found: r.products.length,
      // A shop with few things: without this the assistant goes on looking for more.
      ...(r.products.length === all ? { note: `This is EVERYTHING the store sells right now (${all}). Don't search again.` } : { store_sells: all }),
      products: r.products.slice(0, 10).map(line),
      departments: r.categories.filter((c) => c.count > 0).map((c) => ({ slug: c.slug, name: c.name, products: c.count })),
    };
  },
});

const productDetails = defineTool({
  name: "product_details",
  description: "Everything about one product: description, sizes or colours with price, stock and id (needed for add_to_cart), and what customers say.",
  input: z.strictObject({ slug }),
  doing: "Reading about this product",
  async run(i, ctx) {
    const p = (await shelf()).products.find((x) => x.slug === i.slug);
    if (!p) throw new ToolProblem("There is no product with this slug. Use search_products.");
    ctx.found.set(p.slug, cardOf(p, ctx.market));
    const reviews = await getProductReviews(p.id);
    return {
      name: p.name, brand: p.brand ?? null, description: plain(p.description, 3000), page: `/catalog/${p.slug}`,
      choices: p.variants.map((v) => {
        const price = priceIn(v, MARKETS[ctx.market].currency);
        return { variant_id: v.id, name: v.name, price: price ? formatMoney(price) : "not sold here", stock: stockStatus(v).replaceAll("_", " ") };
      }),
      reviews: reviews.count ? { count: reviews.count, average: Math.round(reviews.average * 10) / 10, latest: reviews.reviews.slice(0, 4).map((r) => ({ stars: r.rating, text: plain(`${r.title} ${r.body}`.trim(), 200) })) } : "No reviews yet",
    };
  },
});

const showProducts = defineTool({
  name: "show_products",
  description: "Show one to four products as cards with photo, price and button. Use it whenever you recommend something.",
  input: z.strictObject({ slugs: z.array(slug).min(1).max(4) }),
  doing: "Choosing for you",
  atMost: 2,
  async run(i, ctx) {
    const { products } = await shelf();
    const items: ProductCard[] = i.slugs.flatMap((s) => products.find((p) => p.slug === s) ?? []).map((p) => cardOf(p, ctx.market));
    if (!items.length) throw new ToolProblem("None of these products exist. Use search_products.");
    ctx.show({ kind: "products", items });
    return `The person now sees ${items.map((x) => x.name).join(", ")} as cards with photo, price and a button to walk there with you in the 3D store. Don't show or list them again. Write one or two sentences: why they fit, and that you would gladly take them there in the 3D store.`;
  },
});

const addToCart = defineTool({
  name: "add_to_cart",
  description: "Put a product in the visitor's cart. Needs the variant_id from product_details.",
  input: z.strictObject({ variant_id: z.string().min(1).max(80), quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY) }),
  doing: "Adding it to your cart",
  async run(i, ctx) {
    const found = await (await getCatalogReader([i.variant_id])).getVariant(i.variant_id);
    if (!found || found.product.status !== "published") throw new ToolProblem("This product isn't sold any more.");
    const already = ctx.cart.find((l) => l.variantId === i.variant_id)?.quantity ?? 0;
    const free = found.variant.stockQuantity - already;
    if (free < i.quantity) throw new ToolProblem(free > 0 ? `Only ${free} more in stock.` : already ? "Everything in stock is already in their cart." : "Sold out.");
    if (already + i.quantity > MAX_LINE_QUANTITY) throw new ToolProblem(`At most ${MAX_LINE_QUANTITY} of one product per order.`);
    ctx.emit({ t: "add-to-cart", variantId: i.variant_id, quantity: i.quantity });
    ctx.cart = ctx.cart.some((l) => l.variantId === i.variant_id) ? ctx.cart.map((l) => (l.variantId === i.variant_id ? { ...l, quantity: l.quantity + i.quantity } : l)) : [...ctx.cart, { variantId: i.variant_id, quantity: i.quantity }];
    ctx.show({ kind: "cart", name: `${found.product.name}${found.product.variants.length > 1 ? ` (${found.variant.name})` : ""}`, quantity: i.quantity });
    return "Added.";
  },
});

const viewCart = defineTool({
  name: "view_cart",
  description: "What is in the visitor's cart now, with current prices, and whether checkout is open.",
  input: z.strictObject({}),
  doing: "Looking at your cart",
  async run(_i, ctx) {
    const closed = checkoutUnavailableReason() !== null;
    if (!ctx.cart.length) return { empty: true, checkout: closed ? "not open yet" : "open" };
    const m = MARKETS[ctx.market];
    const c = await priceCart(ctx.cart, await getCatalogReader(ctx.cart.map((l) => l.variantId)), { currency: m.currency, taxMode: m.taxMode });
    return { items: c.lines.map((l) => ({ name: l.productName, choice: l.variantName, quantity: l.quantity, each: formatMoney(l.unitPrice) })), subtotal: formatMoney(c.subtotal), problems: c.issues.map((x) => x.message), checkout: closed ? "not open yet" : "open at /checkout" };
  },
});

const deliveryPrices = defineTool({
  name: "delivery_prices",
  description: "Delivery price and time to a country, for what is in the cart now.",
  input: z.strictObject({ country: z.string().regex(/^[A-Z]{2}$/).describe("Two letters, e.g. FR, DE, US") }),
  doing: "Checking delivery",
  async run({ country }, ctx) {
    const market = marketForCountry(country);
    if (!market) return { delivers: false, note: "We deliver to the European Union and the USA only." };
    const cart = ctx.cart.length ? await priceCart(ctx.cart, await getCatalogReader(ctx.cart.map((l) => l.variantId)), { currency: market.currency, taxMode: market.taxMode }) : null;
    const options = quoteShipping(await loadShippingZones(ctx.db), { country, currency: market.currency, subtotal: cart?.subtotal.amount ?? 0, weightGrams: 0 });
    if (!options.length) return { delivers: false, note: "No delivery price is set for this country yet." };
    return { delivers: true, for_a_cart_of: cart ? formatMoney(cart.subtotal) : "nothing yet", options: options.map((o) => ({ name: o.name, price: o.isFree ? "free" : formatMoney(o.amount), working_days: o.minDays && o.maxDays ? `${o.minDays}-${o.maxDays} (estimate)` : "not stated" })), note: "The exact price is shown at checkout; it can depend on weight." };
  },
});

const myOrders = defineTool({
  name: "my_orders",
  description: "Orders of the signed-in person: status, contents, tracking, refunds. Give an order number for all details of one.",
  input: z.strictObject({ order_number: z.number().int().positive().optional() }),
  doing: "Looking up your orders",
  async run(i, ctx) {
    if (!ctx.user) throw new ToolProblem("They are not signed in. Use order_form instead, or show_links to /account to sign in.");
    const orders = await listCustomerOrders(ctx.db, ctx.user.email);
    if (!i.order_number) return { orders: orders.slice(0, 10).map((o) => ({ number: o.orderNumber, status: STATUS_LABEL[o.status], date: o.createdAt.slice(0, 10), total: formatMoney(o.total), items: o.itemCount })) };
    const hit = orders.find((o) => o.orderNumber === i.order_number);
    const o = hit && (await getCustomerOrder(ctx.db, hit.id));
    if (!o) throw new ToolProblem("This order isn't in their account.");
    // The signed links go to the person's screen, not to the model.
    const path = (u: string) => u.slice(new URL(u).origin.length);
    ctx.show({ kind: "links", items: [{ label: `Order #${o.orderNumber}`, href: path(orderUrl(ctx.siteUrl, o.id)) }, ...(["paid", "processing", "submitted_to_supplier", "supplier_accepted", "shipped", "delivered"].includes(o.status) ? [{ label: "Cancel or return it", href: path(withdrawUrl(ctx.siteUrl, o.id)) }] : [])] });
    return {
      number: o.orderNumber, status: STATUS_LABEL[o.status], ordered: o.createdAt.slice(0, 10), items: o.items.map((x) => `${x.quantity} × ${x.name}${x.variant ? ` (${x.variant})` : ""}`), total: formatMoney(o.total),
      delivery: { to: `${o.shipTo.city}, ${o.shipTo.country}`, estimate_in_working_days: o.deliveryEstimate ? `${o.deliveryEstimate.minDays}-${o.deliveryEstimate.maxDays} after ordering` : null },
      parcels: o.shipments.map((s) => ({ carrier: s.carrier, tracking_number: s.trackingNumber, last_news: s.events?.[0] ? `${s.events[0].at.slice(0, 10)} ${s.events[0].description}` : null })),
      refunds: o.refunds.map((r) => ({ amount: formatMoney(r.amount), status: r.status })),
      on_their_screen: "Buttons to the order page, and to cancel or return it when that is possible.",
    };
  },
});

const orderForm = defineTool({
  name: "order_form",
  description: "For people who are not signed in: shows a small form (email + order number) that opens their order, or the cancel-and-return page. You don't see what they type.",
  input: z.strictObject({ purpose: z.enum(["track", "return"]) }),
  doing: "Opening the order form",
  async run({ purpose }, ctx) {
    ctx.show({ kind: "order-lookup", target: purpose === "return" ? "withdraw" : "order" });
    return "The form is on their screen.";
  },
});

const mallShops = defineTool({
  name: "mall_shops",
  description: "The other brands' shops that are open in the 3D mall and what they sell. These brands are independent sellers. A product with a buy page can be bought on this site from the brand; the others on the brand's own page.",
  input: z.strictObject({ words: z.string().max(60).optional() }),
  doing: "Walking past the shops",
  async run({ words }) {
    const q = words?.toLowerCase().trim();
    const open = (await loadPublicShops()).filter((s) => s.storefront);
    const hits = open.map((s) => {
      const f = s.storefront!;
      const inName = !q || `${f.brand} ${f.tagline ?? ""}`.toLowerCase().includes(q);
      const products = f.products.filter((p) => inName || `${p.title} ${p.description ?? ""}`.toLowerCase().includes(q!));
      return inName || products.length ? { shop: s.label, where: s.where, visit: `/store?shop=${s.id}`, written_by_the_brand: { brand: f.brand, tagline: f.tagline, products: products.slice(0, 6).map((p) => ({ title: p.title, price: formatMoney({ amount: p.price, currency: p.currency }), ...(p.checkout ? { buy: `/buy/${p.id}` } : {}) })) } } : null;
    }).filter((x) => x !== null);
    return { open_shops: open.length, matching: hits.slice(0, 8) };
  },
});

const guideInStore = defineTool({
  name: "guide_in_store",
  description: "Walk the person to something in the 3D store: you run ahead of them there as a golden dog, and at the shelf you show them price, sizes and stock. Give exactly one: a product of the store (slug), a rented shop (shop, like shop-2), or a place. Use it when they ask where something is, want to see it, or are in the 3D store (page /store).",
  input: z.strictObject({
    product: slug.optional(),
    shop: z.string().regex(/^shop-\d{1,3}$/).optional().describe("From mall_shops: visit /store?shop=shop-2 is shop-2"),
    place: z.enum(Object.keys(GUIDE_PLACES) as [GuidePlace, ...GuidePlace[]]).optional(),
  }).refine((i) => [i.product, i.shop, i.place].filter(Boolean).length === 1, "Give exactly one of product, shop or place"),
  doing: "Calling the golden dog",
  atMost: 1,
  async run(i, ctx) {
    let to: string, title: string;
    if (i.product) {
      const p = (await shelf()).products.find((x) => x.slug === i.product);
      if (!p) throw new ToolProblem("There is no product with this slug. Use search_products.");
      if (!inStore(p)) throw new ToolProblem("This product isn't on a shelf of the 3D store; it is only on the website. Show it with show_products.");
      [to, title] = [`product:${p.slug}`, p.name];
    } else if (i.shop) {
      const s = (await loadPublicShops()).find((x) => x.id === i.shop);
      if (!s) throw new ToolProblem("There is no such shop. Use mall_shops.");
      [to, title] = [`shop:${s.id}`, s.storefront?.brand ?? s.brand ?? s.label];
    } else [to, title] = [`place:${i.place!}`, GUIDE_PLACES[i.place!]];
    ctx.show({ kind: "guide", to, title });
    return `The person now sees a button that starts the walk to ${title} with you as the golden dog. Invite them in one short, warm sentence to come along; you run ahead and they only need to follow. Don't describe the way.`;
  },
});

const rewards = defineTool({
  name: "rewards_club",
  description: "How the rewards club works, and the signed-in person's own points, level and vouchers.",
  input: z.strictObject({}),
  doing: "Checking the rewards club",
  async run(_i, ctx) {
    const program = await loadProgram(ctx.db);
    const mine = ctx.user ? await clubStatus(ctx.db, ctx.user.id, program) : null;
    return { program, page: "/club", mine: mine ? { level: mine.level, points_to_spend: mine.available, points_waiting: mine.pending, vouchers: mine.vouchers.length } : ctx.user ? "Not a member yet: they can join on /club." : "Not signed in." };
  },
});

export const SHOPPER_TOOLS: readonly AgentTool[] = [searchProducts, productDetails, showProducts, addToCart, viewCart, deliveryPrices, myOrders, orderForm, mallShops, guideInStore, rewards, searchWebTool, showChartTool, ...MIND_TOOLS, searchHelpTool, rentalInfoTool, showLinksTool, contactTeamTool, noteGapTool];
