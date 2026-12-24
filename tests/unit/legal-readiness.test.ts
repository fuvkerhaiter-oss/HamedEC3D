import assert from "node:assert/strict";
import { test } from "node:test";
import { legalBlocker } from "../../src/lib/checkout/service";
import { fillLegalPlaceholders } from "../../src/lib/legal/fill";
import { hasDummyDigits, hasPostcodeAndCity, IDENTITY_PENDING_TEXT, isValidItalianVat, isValidRea, legalPageProblems, redactUnverifiedIdentity, legalReadiness, placeholderSignal, sellerIdentityProblems } from "../../src/lib/legal/readiness";
import { LEGAL_PAGES } from "../../src/lib/legal/templates";

const REQUIRED = ["terms", "privacy", "returns"];
const seller = { legalName: "Wego Shiiip S.r.l.", address: "Via Roma 1, 20100 Milano MI, Italy", vatNumber: "IT 07310650846", rea: "MI-2101234", email: "help@wegoshiiip.com" };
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

test("REA: Italian sellers need a real-looking REA; dummy, repeated and malformed numbers are refused", () => {
  for (const v of ["MI-2101234", "RM 1098761", "REA TO-0987", "na 245678".toUpperCase()]) assert.ok(isValidRea(v), v);
  for (const v of ["1234567", "MI-1234567", "MI-1111111", "XX", "MI-12", "[REA NUMBER]"]) assert.ok(!isValidRea(v), v);
  assert.ok(sellerIdentityProblems({ ...seller, rea: "" }).some((p) => p.includes("REA number is missing")));
  assert.ok(sellerIdentityProblems({ ...seller, rea: "1234567" }).some((p) => p.includes("REA")));
  assert.ok(sellerIdentityProblems({ ...seller, rea: "TBD" }).some((p) => p.includes("REA")));
  // Not Italian: REA optional (a US LLC has none).
  assert.deepEqual(sellerIdentityProblems({ legalName: "Wego Shiiip LLC", address: "500 Main St, Austin, TX 78701, USA", vatNumber: "841234590", email: "help@wegoshiiip.com" }), []);
});

test("address: a postcode AND a city are required", () => {
  for (const a of ["Via Roma 1, 20100 Milano MI, Italy", "500 Main St, Austin, TX 78701, USA", "Hauptstr. 5, 10115 Berlin"]) assert.ok(hasPostcodeAndCity(a), a);
  for (const a of ["Via Pollari 82, Italy", "Via Roma 1", "20100", "Via Roma 1, 20100"]) assert.ok(!hasPostcodeAndCity(a), a);
  for (const address of ["Via Pollari 82, Italy", "Via Roma 1, Italy"]) {
    assert.ok(sellerIdentityProblems({ ...seller, address }).some((p) => p.includes("postcode and city")), address);
  }
});

test("template text in legal pages blocks the gate (brackets, TEMPLATE banner, choose-one, dummy numbers)", () => {
  for (const body of ["TEMPLATE — fill in before publishing.\n" + "x".repeat(500), "Sold by [LEGAL COMPANY NAME]. " + "x".repeat(500), "Return costs: CHOOSE ONE. " + "x".repeat(500), "Company register (REA) 1234567. " + "x".repeat(500)]) {
    assert.ok(legalPageProblems([{ slug: "terms", body }], ["terms"]).length > 0, body.slice(0, 40));
  }
});

test("redaction: the live fake identity numbers never reach the public page", () => {
  const live = "This site is operated by WEGO SHIIIP, Via Pollari 82, Italy, VAT number IT12345678901, company register (REA) 1234567. P.IVA 07310650846.";
  const out = redactUnverifiedIdentity(live);
  for (const n of ["12345678901", "1234567", "07310650846"]) assert.ok(!out.includes(n), n);
  assert.ok(out.includes(IDENTITY_PENDING_TEXT));
  assert.ok(out.includes("Via Pollari 82"), "non-number text is kept");
  assert.equal(redactUnverifiedIdentity("Returns within 14 days. Founded 2024."), "Returns within 14 days. Founded 2024.");
});

test("France: entrepreneur individuel with RCS + SIRET + VAT exemption passes; missing or broken numbers fail", async () => {
  const { isValidSiren, isValidFrenchVat, luhnValid } = await import("../../src/lib/legal/readiness");
  // A public SIREN (552 081 317 R.C.S. Paris) used only to exercise the checksums.
  assert.ok(isValidSiren("552 081 317"));
  assert.ok(!isValidSiren("552 081 318") && !isValidSiren("123456789"));
  const key = (12 + 3 * (552081317 % 97)) % 97;
  assert.ok(isValidFrenchVat(`FR${String(key).padStart(2, "0")}552081317`));
  assert.ok(!isValidFrenchVat(`FR${String((key + 1) % 97).padStart(2, "0")}552081317`));
  const siret = (() => { for (let n = 0; n < 100000; n++) { const s = `552081317${String(n).padStart(5, "0")}`; if (luhnValid(s)) return s; } return ""; })();
  const fr = { legalName: "Jean Exemple EI", address: "2 Rue Exemple, 75001 Paris, France", rcs: "552 081 317 R.C.S. Paris", siret, vatExempt: true, email: "help@wegoshiiip.com" };
  assert.deepEqual(sellerIdentityProblems(fr), []);
  assert.ok(sellerIdentityProblems({ ...fr, legalName: "Jean Exemple" }).some((p) => p.includes("EI")));
  assert.ok(sellerIdentityProblems({ ...fr, rcs: "" }).some((p) => p.includes("RCS")));
  assert.ok(sellerIdentityProblems({ ...fr, rcs: "552 081 317" }).some((p) => p.includes("registry city")));
  assert.ok(sellerIdentityProblems({ ...fr, siret: "12345678901234" }).some((p) => p.includes("SIRET")));
  assert.ok(sellerIdentityProblems({ ...fr, vatExempt: false }).some((p) => p.includes("VAT number is missing")));
  assert.deepEqual(sellerIdentityProblems({ ...fr, vatExempt: false, vatNumber: `FR${String(key).padStart(2, "0")}552081317` }), []);
  assert.ok(!sellerIdentityProblems(fr).some((p) => p.includes("REA")), "no Italian REA for a French seller");
});
