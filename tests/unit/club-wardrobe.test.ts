import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PROGRAM } from "../../src/lib/club/program";
import { checkStageName, cleanLook, DEFAULT_LOOK, findPiece, fitLook, isOpen, needText, nextPieces, openedBetween, PIECES, piecesOf, pointsFor, SLOTS, tooEarly, type Look } from "../../src/lib/club/wardrobe";

const P = DEFAULT_PROGRAM;
const ROYAL: Look = { ...DEFAULT_LOOK, outfit: "royal", hat: "crown", back: "mantle", dance: "royal" };

test("every slot starts with something free, ids are unique in their slot, and there is enough to look forward to", () => {
  for (const slot of SLOTS) {
    const list = piecesOf(slot);
    assert.equal(list[0]!.need, null, `${slot}: the first piece is free`);
    assert.equal(new Set(list.map((p) => p.id)).size, list.length);
    assert.ok(list.some((p) => p.pro), `${slot} has pro pieces`);
  }
  assert.equal(piecesOf("outfit").length, 12);
  assert.equal(piecesOf("dance").length, 12);
  assert.ok(piecesOf("outfit").filter((p) => !p.need).length >= 4, "simple clothes are free");
  // The way up is never empty for long: something new at least every 500 points up to the last level.
  const steps = [...new Set(PIECES.map((p) => pointsFor(p, P)))].sort((a, b) => a - b);
  for (let i = 1; i < steps.length; i++) assert.ok(steps[i]! - steps[i - 1]! <= 500, `nothing between ${steps[i - 1]} and ${steps[i]}`);
});

test("1,000 points open the royal costume, the crown, the mantle and the bow, and not one point earlier", () => {
  assert.deepEqual(openedBetween(999, 1000, P).map((p) => `${p.slot}:${p.id}`).sort(), ["back:mantle", "dance:royal", "hat:crown", "outfit:royal"]);
  assert.equal(tooEarly(ROYAL, 999, P)?.id, "royal");
  assert.equal(tooEarly(ROYAL, 1000, P), null);
  assert.deepEqual(fitLook(ROYAL, 1000, P), ROYAL);
  assert.deepEqual(fitLook(ROYAL, 999, P), { ...ROYAL, outfit: "classic", hat: "none", back: "none", dance: "dance" });
});

test("levels follow the owner's own table, also when a level is removed or renamed", () => {
  const legend = findPiece("outfit", "legend")!;
  assert.equal(pointsFor(legend, P), 2000);
  assert.equal(needText(legend, P), "Legend · 2,000 points");
  const three = { levels: P.levels.slice(0, 3) };
  assert.equal(pointsFor(legend, three), 300, "a level that no longer exists counts as the highest one");
  assert.ok(isOpen(legend, 300, three));
  assert.equal(needText(findPiece("hat", "crown")!, P), "1,000 points");
  assert.equal(needText(findPiece("outfit", "hoodie")!, P), "Free");
});

test("what opens next", () => {
  const first = nextPieces(0, P)!;
  assert.deepEqual([first.points, first.missing], [30, 30]);
  assert.equal(nextPieces(990, P)!.missing, 10);
  assert.equal(nextPieces(1_000_000, P), null);
});

test("whatever comes in, only known parts come out", () => {
  for (const raw of [null, undefined, 5, "x", [], {}, { outfit: "__proto__", hat: "constructor", skin: 99, hair: -1, cut: 1.5, color: "red;background:url(x)" }]) {
    const l = cleanLook(raw);
    for (const slot of SLOTS) assert.ok(findPiece(slot, l[slot]), `${slot}: ${l[slot]}`);
    assert.match(l.color, /^#[0-9a-f]{6}$/);
    assert.equal(fitLook(l, 0, P).outfit, "classic");
  }
  assert.deepEqual(cleanLook(ROYAL), ROYAL);
  assert.deepEqual(cleanLook({ ...ROYAL, extra: "x" }), ROYAL);
  assert.equal(cleanLook({ outfit: "crown" }).outfit, "classic", "a hat is not an outfit");
});

test("names for the stage: normal names pass, insults, addresses and fake staff don't", () => {
  for (const ok of ["Luna", "  Max   & ".replace("&", "B"), "Zoé", "Jean-Pierre", "O’Neil", "Team 42", "Лиза", "李小龙"]) assert.ok("name" in checkStageName(ok), ok);
  assert.deepEqual(checkStageName("  Max   B "), { name: "Max B" });
  for (const no of ["", "A", "x".repeat(21), "Sh1t", "F u.c k", "wego admin", "Support", "call 0612345678", "shop.com", "<b>hi</b>", "🙂🙂", "42", "a\u202Eb", null, 7]) assert.ok("problem" in checkStageName(no), String(no));
});
