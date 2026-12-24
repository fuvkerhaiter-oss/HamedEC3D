import assert from "node:assert/strict";
import { test } from "node:test";
import { countPlaceholders, fillLegalPlaceholders, legalFactsFromEnv } from "../../src/lib/legal/fill";
import { RENEWAL_GRACE_DAYS, TRIAL_DAYS, TRIAL_HOLD } from "../../src/lib/rentals/trial";
import { LEGAL_PAGES } from "../../src/lib/legal/templates";
import { FRENCH_LEGAL_PAGES } from "../../src/lib/legal/texts/fr";

test("facts from Settings + env; multi-line address joined; bad URL ignored", () => {
  const f = legalFactsFromEnv({ legalName: " Wego Srl ", vatNumber: "IT123", address: "Via Roma 1\n20100 Milano\n" }, { SUPPORT_EMAIL: "help@shop.test", NEXT_PUBLIC_SITE_URL: "https://www.shop.test" });
  assert.deepEqual(f, { legalName: "Wego Srl", vatNumber: "IT123", rea: null, rcs: null, siret: null, tva: "TVA IT123", address: "Via Roma 1, 20100 Milano", supportEmail: "help@shop.test", domain: "www.shop.test" });
  assert.equal(legalFactsFromEnv({}, { NEXT_PUBLIC_SITE_URL: "not a url" }).domain, null);
});

test("fills known placeholders everywhere, leaves business choices and missing facts", () => {
  const terms = LEGAL_PAGES.find((p) => p.slug === "terms")!.body;
  const out = fillLegalPlaceholders(terms, { legalName: "Wego Srl", supportEmail: "help@shop.test" });
  assert.ok(!out.includes("[LEGAL COMPANY NAME]") && !out.includes("[SUPPORT EMAIL]"));
  assert.ok(out.includes("Wego Srl") && out.includes("help@shop.test"));
  assert.ok(out.includes("[VAT NUMBER]"), "unknown fact stays");
  assert.ok(countPlaceholders(out) < countPlaceholders(terms));
  assert.ok(countPlaceholders(out) > 0, "choices remain for the owner");
});

test("model-form blanks are not counted as placeholders", () => {
  assert.equal(countPlaceholders("Ordered on [ ] / [NAME] and [You pay / We pay]"), 2);
});

test("French texts: one consistent seller identity; Settings fills SIRET, TVA and email", () => {
  const facts = legalFactsFromEnv({ siret: "73282932000074", vatExempt: true, email: "aide@shop.test" }, {});
  for (const p of FRENCH_LEGAL_PAGES) {
    assert.ok(p.body.includes("Aymen Bensalem EI, 2 Rue de la Garenne, 77157 Everly, France") || p.slug === "legal-notice", p.slug);
    const out = fillLegalPlaceholders(p.body, facts);
    for (const ph of ["[SIRET]", "[TVA]", "[EMAIL DE CONTACT]"]) assert.ok(!out.includes(ph), `${p.slug} ${ph}`);
  }
  const notice = fillLegalPlaceholders(FRENCH_LEGAL_PAGES.find((p) => p.slug === "legal-notice")!.body, facts);
  assert.ok(notice.includes("104 924 493 R.C.S. Melun") && notice.includes("TVA non applicable, art. 293 B du CGI"));
  const rental = FRENCH_LEGAL_PAGES.find((p) => p.slug === "conditions-location")!.body;
  assert.ok(rental.includes(`essai gratuit de ${TRIAL_DAYS} jours`) && rental.includes(`impayée ${RENEWAL_GRACE_DAYS} jours`), "same rules as the code");
  for (const hold of Object.values(TRIAL_HOLD)) assert.ok(rental.includes(String(hold / 100)), `card check of ${hold / 100} is disclosed`);
});
