import assert from "node:assert/strict";
import { test } from "node:test";
import { legalBlocker } from "../../src/lib/checkout/service";
import { fillLegalPlaceholders } from "../../src/lib/legal/fill";
import { hasDummyDigits, isValidItalianVat, legalPageProblems, legalReadiness, placeholderSignal, sellerIdentityProblems } from "../../src/lib/legal/readiness";
import { LEGAL_PAGES } from "../../src/lib/legal/templates";

const REQUIRED = ["terms", "privacy", "returns"];
const seller = { legalName: "Wego Shiiip S.r.l.", address: "Via Roma 1, 20100 Milano MI, Italy", vatNumber: "IT 07310650846", email: "help@wegoshiiip.com" };
const realBody = (name: string) =>
  `These terms are between you and ${name}, registered at Via Roma 1, 20100 Milano, VAT IT07310650846. `.repeat(10);

test("the shipped templates are never 'ready', even with every known fact filled in", () => {
  const pages = LEGAL_PAGES.filter((p) => REQUIRED.includes(p.slug)).map((p) => ({
    slug: p.slug,
    body: fillLegalPlaceholders(p.body, { legalName: seller.legalName, vatNumber: seller.vatNumber, address: seller.address, supportEmail: seller.email, domain: "wegoshiiip.com" }),
  }));
  const problems = legalPageProblems(pages, REQUIRED);
  assert.equal(problems.length, 3, problems.join("\n"));
});

test("placeholder signals: brackets, mustache, TODO, lorem, XXX, example emails, TEMPLATE banner", () => {
  for (const t of ["Sold by [LEGAL COMPANY NAME].", "VAT {{vat}}", "Address: TODO", "Lorem ipsum dolor", "VAT XXXXXX", "write to a@example.com", "TEMPLATE — fill in", "[REA NUMBER]", "Your Company Name Ltd", "<insert address>"]) {
    assert.ok(placeholderSignal(t), t);
  }
  assert.equal(placeholderSignal("Sold by Wego Shiiip S.r.l., Via Roma 1, Milano. VAT IT07310650846."), null);
});

test("seller identity: missing, placeholder and fake VAT numbers are refused", () => {
  assert.deepEqual(sellerIdentityProblems(seller), []);
  assert.equal(sellerIdentityProblems(null).length, 3);
  assert.ok(sellerIdentityProblems({ ...seller, legalName: "[LEGAL COMPANY NAME]" }).some((p) => p.includes("placeholder")));
  for (const vat of ["123", "IT00000000000", "TBD", "[VAT NUMBER]", "ITXXXXXXXXXX"]) {
    assert.ok(sellerIdentityProblems({ ...seller, vatNumber: vat }).some((p) => p.includes("VAT")), vat);
  }
  assert.ok(sellerIdentityProblems({ ...seller, address: "Milano" }).some((p) => p.includes("address")));
});

test("filled pages + complete identity pass; missing/short pages and an unnamed seller fail", () => {
  const pages = REQUIRED.map((slug) => ({ slug, body: realBody(seller.legalName) }));
  assert.deepEqual(legalReadiness(pages, seller, REQUIRED), []);
  assert.ok(legalReadiness(pages.slice(0, 2), seller, REQUIRED).some((p) => p.includes("returns page is not published")));
  assert.ok(legalReadiness([{ slug: "terms", body: "Short." }, ...pages.slice(1)], seller, REQUIRED).some((p) => p.includes("too short")));
  const other = REQUIRED.map((slug) => ({ slug, body: realBody("Someone Else S.p.A.") }));
  assert.ok(legalReadiness(other, seller, REQUIRED).some((p) => p.includes("does not name")));
});

test("legalBlocker returns generic coming soon message in production without leaking details", async () => {
  const emptyDb = (async () => []) as unknown as Parameters<typeof legalBlocker>[0];
  const failingDb = (async () => {
    throw new Error("db error");
  }) as unknown as Parameters<typeof legalBlocker>[0];
  const prodEnv = { ...process.env, NODE_ENV: "production" as const };
  const devEnv = { ...process.env, NODE_ENV: "development" as const };

  assert.equal(await legalBlocker(emptyDb, prodEnv), "Checkout is coming soon.");
  assert.equal(await legalBlocker(failingDb, prodEnv), "Checkout is coming soon.");
  assert.equal(await legalBlocker(emptyDb, devEnv), null);
});

test("Italian Partita IVA check digit; sequential dummy numbers are refused (the live site had IT12345678901 / REA 1234567)", () => {
  for (const v of ["07310650846", "IT02114250984", "IT 04820170365"]) assert.ok(isValidItalianVat(v), v);
  for (const v of ["IT12345678901", "IT07310650845", "IT0731065084", "12345"]) assert.ok(!isValidItalianVat(v), v);
  assert.ok(hasDummyDigits("1234567") && hasDummyDigits("IT12345678901") && hasDummyDigits("REA 9876543"));
  assert.ok(!hasDummyDigits("IT07310650846") && !hasDummyDigits("20100"));
  const live = { legalName: "WEGO SHIIIP", address: "Via Pollari 82, Italy", vatNumber: "IT12345678901", email: "support@wegoshiiip.com" };
  const problems = sellerIdentityProblems(live);
  assert.ok(problems.some((p) => p.includes("VAT")), problems.join("; "));
  assert.ok(problems.some((p) => p.includes("postcode")), problems.join("; "));
  assert.ok(sellerIdentityProblems({ ...seller, vatNumber: "IT07310650845" }).some((p) => p.includes("check digit")));
  assert.match(placeholderSignal("company register (REA) 1234567") ?? "", /dummy number/);
});
