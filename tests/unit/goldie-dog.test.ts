import assert from "node:assert/strict";
import { test } from "node:test";
import type { Product } from "../../src/lib/catalog/types";
import { GUIDE_PLACES, guideLink, readGuide } from "../../src/lib/store-guide";
import type { PublicShop } from "../../src/features/rentals/format";
import { SITE } from "../../src/features/mall-plan/plan-data";
import { placeBubble, type Screen } from "../../src/features/store3d/goldie/bubble";
import { JOINT, pose, type Pose, S } from "../../src/features/store3d/goldie/dog";
import { around, comfortable, heelSpot } from "../../src/features/store3d/goldie/heel";
import { type Goal, goalFor, type World } from "../../src/features/store3d/goldie/goals";
import { STORE_CONFIG, STORE_ENV } from "../../src/features/store3d/env/hall";
import { buildStoreLayout } from "../../src/features/store3d/layout";
import { wantsGoldie } from "../../src/features/store3d/map/deep-link";
import { shelfLabels } from "../../src/features/store3d/map/map-geometry";
import { buildNav, findRoute, inSight, pointAt } from "../../src/features/store3d/map/nav";
import { allPlaces } from "../../src/features/store3d/map/places";
import { hallObstacles, mallObstaclesFor } from "../../src/features/store3d/obstacles";

const product = (id: string, name: string, over: Partial<Product> = {}): Product => ({
  id, slug: id, name, description: `${name} for happy animals.`, categoryId: "c1", status: "published", imageUrl: null, asset: { glbUrl: null, heightMeters: 0.2 },
  variants: [{ id: `${id}-v`, sku: id, name: "One size", stockQuantity: 9, prices: [{ currency: "EUR", amount: 1290 }] }], ...over,
}) as unknown as Product;
const variant = (name: string, amount: number, stock: number) => ({ id: name, sku: name, name, stockQuantity: stock, prices: [{ currency: "EUR", amount }] });
const products = [product("bed", "Dog Bed", { variants: [variant("S", 1990, 0), variant("L", 2990, 3)] } as unknown as Partial<Product>), product("rope", "Rope Toy"), product("gone", "Old Leash", { variants: [variant("One", 500, 0)] } as unknown as Partial<Product>), product("web-only", "Gift Card", { shelf: { hiddenInStore: true } } as unknown as Partial<Product>)];
const layout = buildStoreLayout([{ id: "c1", slug: "dogs", name: "Dogs" } as never], products, STORE_ENV, "all");
const TENANT = "4c476863-1c50-417e-8ebd-5c199f80b3d0";
const shops = new Map<string, PublicShop>([["shop-2", { id: "shop-2", label: "SHOP 02", state: "rented", brand: "Pawsome", storefront: { brand: "Pawsome", tagline: "Toys that last", products: [{ id: TENANT, title: "Tug Ring", description: "Soft fleece.", price: 990, currency: "EUR" }] } } as unknown as PublicShop]]);
const world: World = { products, layout, shops, places: allPlaces(shops, shelfLabels(layout.signs)), market: "EU", from: [STORE_CONFIG.spawn[0], STORE_CONFIG.spawn[2]] };
const goal = (to: string): Goal => { const g = goalFor(to, world); assert.ok(typeof g !== "string", String(g)); return g; };

test("what Goldie is told: only goals that can exist", () => {
  assert.deepEqual(readGuide("product:cat-fountain"), { kind: "product", slug: "cat-fountain" });
  assert.deepEqual(readGuide(`shop:shop-2:${TENANT}`), { kind: "shop", shopId: "shop-2", productId: TENANT });
  for (const bad of ["", "product:", "product:../x", "product:a:b", "shop:2", "shop:shop-2:x", "place:toString", "place:nowhere", "javascript:alert(1)", null]) assert.equal(readGuide(bad), null, String(bad));
  assert.equal(wantsGoldie(new URL(guideLink("product:rope"), "https://x.test").search), "product:rope");
  assert.equal(wantsGoldie("?goldie=%3Cscript%3E"), null);
});

test("every goal is a real place one can walk to from the doors", () => {
  const nav = buildNav([...hallObstacles(), ...mallObstaclesFor([])], SITE);
  for (const to of [...Object.keys(GUIDE_PLACES).map((p) => `place:${p}`), "product:bed", "product:rope", "shop:shop-2", `shop:shop-2:${TENANT}`, "shop:shop-40"]) {
    const g = goal(to);
    const route = findRoute(nav, [STORE_CONFIG.spawn[0], STORE_CONFIG.spawn[2]], [g.place.x, g.place.z]);
    assert.ok(route, to);
    const end = route.points.at(-1)!;
    assert.ok(Math.hypot(end[0] - g.place.x, end[1] - g.place.z) < 1.5, `${to} ends ${Math.hypot(end[0] - g.place.x, end[1] - g.place.z).toFixed(1)} m away`);
  }
});

test("what he tells at the shelf: price, sizes, stock; and honest words when there is no way", () => {
  const bed = goal("product:bed");
  assert.deepEqual([bed.price, bed.lines[0]], ["from €19.90", "Only 3 left."]);
  assert.match(bed.lines[1]!, /S €19\.90 \(sold out\), L €29\.90/);
  assert.deepEqual(bed.action, { kind: "product", productId: "bed" });
  // He looks at the goods, the shopper stands in front of them.
  assert.ok(Math.abs(Math.hypot(bed.look[0] - bed.place.x, bed.look[2] - bed.place.z) - 1.95) < 0.05);
  assert.equal(goal("product:gone").lines[0], "Sold out right now.");
  const ring = goal(`shop:shop-2:${TENANT}`);
  assert.deepEqual([ring.title, ring.price, ring.lines[0]], ["Tug Ring", "€9.90", "Sold by Pawsome, who rents this shop."]);
  assert.match(goal("shop:shop-2").lines.join(" "), /Toys that last On the shelves: Tug Ring €9\.90/);
  assert.match(String(goalFor("product:web-only", world)), /isn't on a shelf/);
  assert.match(String(goalFor("product:unknown", world)), /isn't in the store/);
});

test("the way: straight where it is free, a point at any distance along it", () => {
  const nav = buildNav([{ minX: 10, maxX: 11, minZ: -5, maxZ: 5 } as never], { minX: 0, maxX: 20, minZ: -10, maxZ: 10 });
  assert.equal(inSight(nav, [2, 0], [8, 0]), true);
  assert.equal(inSight(nav, [2, 0], [18, 0]), false);
  assert.deepEqual([pointAt([[0, 0], [4, 0], [4, 4]], 6), pointAt([[0, 0], [4, 0]], 99)], [[4, 2], [4, 0]]);
});

test("the speech bubble: over his ears, inside the picture, off the map, pointing to him when he is out of sight", () => {
  const s: Screen = { w: 1280, h: 760, top: 56, bottom: 84, map: [1040, 0, 1280, 240] };
  const over = placeBubble({ x: 600, y: 400 }, true, 300, 90, s);
  assert.deepEqual([over.side, over.top], ["down", 400 - 16 - 90]);
  assert.equal(over.left + over.tail, 600, "the point is right above his ears");
  assert.equal(placeBubble({ x: 640, y: 120 }, true, 300, 160, s).side, "right", "no room above: beside his head");
  assert.deepEqual([placeBubble(null, true, 300, 90, s).side, placeBubble(null, false, 300, 90, s).side], ["right", "left"]);
  for (const head of [{ x: 5, y: 80 }, { x: 1275, y: 200 }, { x: 1200, y: 330 }, { x: 640, y: 759 }, null]) {
    const b = placeBubble(head, true, 320, 180, s);
    assert.ok(b.left >= 12 && b.left + 320 <= 1268 && b.top >= 56 && b.top + 180 <= 760, JSON.stringify([head, b]));
    assert.ok(!(b.left < 1280 && b.left + 320 > 1040 && b.top < 240), `over the map: ${JSON.stringify([head, b])}`);
  }
});

test("his body: standing, trotting and sitting keep the paws on the floor", () => {
  const out: Pose = { hipY: 0, tilt: 0, legs: [0, 0, 0, 0], bob: 0 };
  const stand = { ...pose(0, 1, 0, out) };
  assert.deepEqual([stand.tilt, stand.bob, Math.round(stand.hipY * 1000)], [0, 0, Math.round(JOINT.hip[1] * S * 1000)]);
  pose(0, Math.PI / 2, 1, out);
  assert.ok(out.legs[0] > 0.5 && Math.abs(out.legs[0] + out.legs[1]) < 1e-9 && out.legs[0] === out.legs[3], "legs move in pairs across the body");
  pose(1, 2, 1, out);
  const shoulder = out.hipY + Math.sin(out.tilt) * (JOINT.shoulder[0] - JOINT.hip[0]) * S;
  assert.ok(Math.abs(shoulder - JOINT.shoulder[1] * S) < 0.03, `front paws ${((shoulder - JOINT.shoulder[1] * S) * 100).toFixed(1)} cm off the floor`);
  assert.equal(out.bob, 0);
});

test("Goldie stays at the shopper's side: in the picture, never in front of the trolley, never through them", () => {
  const you = { x: 0, z: 0, yaw: 0 }; // looks towards -z
  const free = (x: number, z: number): [number, number] => [x, z];
  for (const tall of [false, true]) {
    const spot = heelSpot(you, [1, -1], [0, 0], tall, free)!;
    assert.ok(comfortable(you, spot[0], spot[1], tall), "a place he is happy with");
    assert.ok(spot[0] > 0, "on the side he came from");
    assert.ok(heelSpot(you, [-1, -1], [0, 0], tall, free)![0] < 0);
  }
  const ahead = heelSpot(you, [1, -1], [0, -3], false, free)!;
  assert.ok(ahead[1] < heelSpot(you, [1, -1], [0, 0], false, free)![1] - 1, "further ahead while the shopper walks");
  // A shelf 1.5 m ahead: he sits beside the shopper. A shelf on the right: he changes sides.
  assert.ok(Math.abs(heelSpot(you, [1, -1], [0, 0], false, (x, z) => (z < -1.4 ? [x, -0.2] : [x, z]))![1]) < 1);
  assert.ok(heelSpot(you, [1, -1], [0, 0], false, (x, z) => (x > 0.5 ? null : [x, z]))![0] < 0);
  assert.equal(heelSpot(you, [1, -1], [0, 0], false, () => null), null);
  // Behind them, called to the front: the way leads around, not through.
  for (let [x, z] = [0.2, 3], n = 0; n < 40; n++) {
    const to = around(you, [x, z], [1.25, -2.5]);
    const far = Math.hypot(to[0] - x, to[1] - z);
    if (far < 0.05) break;
    [x, z] = [x + ((to[0] - x) / far) * 0.4, z + ((to[1] - z) / far) * 0.4];
    assert.ok(Math.hypot(x, z) > 1.05, `too close: ${x.toFixed(1)}, ${z.toFixed(1)}`);
    assert.ok(n < 39, "he gets there");
  }
});
