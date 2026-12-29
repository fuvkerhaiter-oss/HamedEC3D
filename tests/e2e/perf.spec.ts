import { expect, test, type Page } from "@playwright/test";

/**
 * Performance budgets (production build, before any user interaction). Fails CI when the home page grows past them.
 * Weight = encoded bytes of every response the page fetched (Resource Timing transferSize, falling back to
 * encodedBodySize for cached/opaque entries), measured after load + a quiet period so idle prefetches are counted.
 * The headless CI browser has no GPU and no network throttling, so LCP here is a regression guard, not a field value.
 */
const MB = 1024 * 1024;
const BUDGETS = {
  phoneHome: { bytes: 1.5 * MB, lcp: 1500, cls: 0.05 },
  desktopHome: { bytes: 3 * MB, lcp: 1500, cls: 0.05 },
  phoneCatalog: { bytes: 1 * MB },
  phoneProduct: { bytes: 1 * MB },
};

interface Measured {
  bytes: number;
  lcp: number;
  cls: number;
  models: string[];
  audio: string[];
  largest: { name: string; size: number }[];
}

async function measure(page: Page, path: string, settleMs = 6000): Promise<Measured> {
  await page.addInitScript(() => {
    const w = window as unknown as { __lcp: number; __cls: number };
    w.__lcp = 0;
    w.__cls = 0;
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) w.__lcp = Math.max(w.__lcp, e.startTime);
    }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) w.__cls += e.value;
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.goto(path, { waitUntil: "load" });
  await page.waitForTimeout(settleMs); // idle-time prefetches (requestIdleCallback) happen in this window
  return page.evaluate(() => {
    const w = window as unknown as { __lcp: number; __cls: number };
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    const res = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    const size = (e: PerformanceResourceTiming) => e.transferSize || e.encodedBodySize || 0;
    const all = [{ name: nav.name, size: size(nav as unknown as PerformanceResourceTiming) }, ...res.map((e) => ({ name: e.name, size: size(e) }))];
    return {
      bytes: all.reduce((a, e) => a + e.size, 0),
      lcp: w.__lcp,
      cls: w.__cls,
      models: res.map((e) => e.name).filter((n) => /\.(glb|gltf|ktx2)(\?|$)/.test(n)),
      audio: res.map((e) => e.name).filter((n) => /\.(mp3|ogg|wav|m4a)(\?|$)/.test(n)),
      largest: all.sort((a, b) => b.size - a.size).slice(0, 6).map((e) => ({ name: e.name.replace(location.origin, ""), size: e.size })),
    };
  });
}

const report = (label: string, m: Measured) =>
  console.log(`[perf] ${label}: ${(m.bytes / MB).toFixed(2)} MB, LCP ${Math.round(m.lcp)} ms, CLS ${m.cls.toFixed(3)}; largest: ${m.largest.map((l) => `${l.name} ${(l.size / 1024).toFixed(0)} KB`).join(", ")}`);

test.describe("performance budgets", () => {
  // Three first pages: the question, and the landing page of each side.
  for (const path of ["/", "/shop", "/sell"]) test(`phone ${path} ≤ 1.5 MB, LCP ≤ 1.5 s, CLS < 0.05, no 3D models or audio before interaction`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
    const page = await ctx.newPage();
    const m = await measure(page, path);
    report(`phone ${path}`, m);
    expect(m.models, "no 3D models before somebody asks for them").toEqual([]);
    expect(m.audio, "no audio before interaction").toEqual([]);
    expect(m.bytes).toBeLessThanOrEqual(BUDGETS.phoneHome.bytes);
    expect(m.lcp).toBeLessThanOrEqual(BUDGETS.phoneHome.lcp);
    expect(m.cls).toBeLessThan(BUDGETS.phoneHome.cls);
    await ctx.close();
  });

  for (const path of ["/", "/shop", "/sell"]) test(`desktop ${path} ≤ 3 MB (incl. any idle prefetch), LCP ≤ 1.5 s, CLS < 0.05, no audio`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const m = await measure(page, path, 9000);
    report(`desktop ${path}`, m);
    expect(m.audio, "no audio before interaction").toEqual([]);
    expect(m.bytes).toBeLessThanOrEqual(BUDGETS.desktopHome.bytes);
    expect(m.lcp).toBeLessThanOrEqual(BUDGETS.desktopHome.lcp);
    expect(m.cls).toBeLessThan(BUDGETS.desktopHome.cls);
    await ctx.close();
  });

  test("phone catalog and product page ≤ 1 MB each", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
    const page = await ctx.newPage();
    const catalog = await measure(page, "/catalog", 2000);
    report("phone catalog", catalog);
    expect(catalog.bytes).toBeLessThanOrEqual(BUDGETS.phoneCatalog.bytes);
    const href = await page.locator('a[href^="/catalog/"]').first().getAttribute("href");
    await ctx.close();
    // Fresh context: a first visit straight to the product page (nothing cached from the catalog).
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
    const product = await measure(await ctx2.newPage(), href!, 2000);
    report(`phone product ${href}`, product);
    expect(product.bytes).toBeLessThanOrEqual(BUDGETS.phoneProduct.bytes);
    expect(product.models).toEqual([]);
    await ctx2.close();
  });
});
