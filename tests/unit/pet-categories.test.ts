import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LEGACY_SUPERMARKET_SLUGS, PET_CATEGORIES } from "../../src/lib/catalog/pet-categories";

const sql = readFileSync(new URL("../../supabase/migrations/20261208000001_pet_categories.sql", import.meta.url), "utf8");

test("pet categories: the migration creates exactly the shared config (slug, name, order) + a 3D section each", () => {
  for (const c of PET_CATEGORIES) {
    assert.ok(sql.includes(`('${c.slug}', '${c.name}', ${c.sortOrder}, true)`), `category row for ${c.slug}`);
  }
  const rows = sql.match(/\('[a-z-]+', '[^']+', \d+, true\)/g) ?? [];
  assert.equal(rows.length, PET_CATEGORIES.length, "no extra categories");
  const sectionList = sql.match(/where c\.slug in \(([^)]+)\)\s*on conflict/)?.[1] ?? "";
  assert.deepEqual(sectionList.split(",").map((s) => s.trim().replace(/'/g, "")), PET_CATEGORIES.map((c) => c.slug));
});

test("pet categories: the old supermarket departments are never deleted, only hidden when they hold no real product", () => {
  assert.ok(!/\bdelete\b/i.test(sql.replace(/--[^\n]*/g, "")), "no DELETE");
  assert.match(sql, /set is_active = false/);
  assert.match(sql, /p\.is_mock = false/);
  for (const s of LEGACY_SUPERMARKET_SLUGS) assert.ok(sql.includes(`'${s}'`), s);
});

test("pet categories: unique slugs and names, pet-only wording, valid slugs", () => {
  assert.equal(new Set(PET_CATEGORIES.map((c) => c.slug)).size, PET_CATEGORIES.length);
  assert.equal(new Set(PET_CATEGORIES.map((c) => c.name)).size, PET_CATEGORIES.length);
  for (const c of PET_CATEGORIES) {
    assert.match(c.slug, /^[a-z0-9-]+$/);
    assert.ok(c.metaDescription.length >= 50 && c.metaDescription.length <= 160, c.slug);
    assert.ok(!/pantry|snack|household|supermarket/i.test(c.name + c.metaDescription), c.slug);
  }
});
