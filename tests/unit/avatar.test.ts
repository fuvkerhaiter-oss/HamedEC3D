import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { cleanLook, PIECES, piecesOf, type DanceId, type Look } from "../../src/lib/club/wardrobe";
import { borrowShape, returnShape } from "../../src/features/store3d/avatar/build";
import { DANCE_IDS, danceLength, dancePose, proudPose, standPose, walkPose } from "../../src/features/store3d/avatar/dances";
import { applyPose, J, JOINTS, makeRig, newPose } from "../../src/features/store3d/avatar/rig";
import { wantsWardrobe } from "../../src/features/store3d/map/deep-link";
import { cleanEmote, emoteMs, EMOTES } from "../../src/features/store3d/multiplayer/emotes";

/** Checks one shape: whole, on the floor, as tall as a person (with a hat), and light enough for a phone. */
function check(look: Look, q: number, name: string): void {
  const { geometry: g } = borrowShape(look, q);
  const [p, n, w, j] = ["position", "normal", "skinWeight", "skinIndex"].map((a) => g.getAttribute(a)!.array as ArrayLike<number>) as [ArrayLike<number>, ArrayLike<number>, ArrayLike<number>, ArrayLike<number>];
  let [low, high] = [9, -9];
  for (let i = 0; i < p.length; i += 3) {
    assert.ok(Number.isFinite(p[i]! + p[i + 1]! + p[i + 2]! + n[i]! + n[i + 1]! + n[i + 2]!), `${name}: broken point`);
    low = Math.min(low, p[i + 1]!);
    high = Math.max(high, p[i + 1]!);
  }
  assert.ok(low > -0.03 && low < 0.03, `${name}: lowest point at ${low.toFixed(3)} m`);
  assert.ok(high > 1.7 && high < 2.35, `${name}: ${high.toFixed(2)} m tall`);
  for (let i = 0; i < w.length; i += 4) {
    const sum = w[i]! + w[i + 1]! + w[i + 2]! + w[i + 3]!;
    assert.ok(Math.abs(sum - 1) < 0.02, `${name}: a point hangs on its joints with ${sum}`);
    for (let k = 0; k < 4; k++) assert.ok(j[i + k]! >= 0 && j[i + k]! < JOINTS, `${name}: joint ${j[i + k]}`);
  }
  assert.ok(g.index!.count / 3 < 48_000 * q + 6_000, `${name}: ${g.index!.count / 3} triangles`);
  returnShape(look, q);
}

test("every outfit, hat and back piece makes a whole character, for both bodies and on phones", () => {
  for (const avatar of ["woman", "man"] as const) {
    for (const p of PIECES.filter((x) => x.slot !== "dance")) check(cleanLook({ avatar, [p.slot]: p.id }), 0.5, `${avatar} ${p.id}`);
    for (const cut of [0, 1, 2, 3]) check(cleanLook({ avatar, cut }), 0.5, `${avatar} haircut ${cut}`);
  }
  check(cleanLook({ outfit: "royal", hat: "crown", back: "mantle" }), 1, "full detail");
});

test("shapes are shared and given back", () => {
  const look = cleanLook({ outfit: "hoodie" });
  const [a, b] = [borrowShape(look, 0.4), borrowShape({ ...look, dance: "dab" }, 0.4)];
  assert.equal(a.geometry, b.geometry, "the dance doesn't change the clothes");
  returnShape(look, 0.4);
  returnShape(look, 0.4);
});

test("dances loop, keep their shoes on the floor and never tear a joint", () => {
  assert.deepEqual([...DANCE_IDS].sort(), piecesOf("dance").map((p) => p.id).sort(), "every dance of the wardrobe can be danced");
  const rig = makeRig("man", false);
  const holder = new THREE.Group();
  holder.add(rig.bones[0]!);
  const at = new THREE.Vector3();
  const pose = newPose();
  const [start, end] = [newPose(), newPose()];
  for (const id of DANCE_IDS) {
    const len = danceLength(id);
    dancePose(start, id, 0);
    dancePose(end, id, len);
    assert.ok(start.every((v, i) => Math.abs(v - end[i]!) < 0.02 || Math.abs(Math.abs(v - end[i]!) - Math.PI * 2) < 0.02), `${id} ends where it starts`);
    for (let t = 0; t < len; t += 1 / 20) {
      dancePose(pose, id, t);
      assert.ok(pose.every(Number.isFinite), `${id} at ${t.toFixed(2)}`);
      applyPose(rig, pose, 0);
      holder.updateMatrixWorld(true);
      for (const f of [J.footL, J.footR]) {
        at.setFromMatrixPosition(rig.bones[f]!.matrixWorld);
        assert.ok(at.y > 0.03, `${id} at ${t.toFixed(2)} s: a foot is ${at.y.toFixed(3)} m high`);
        assert.ok(Math.hypot(at.x, at.z) < 1.4, `${id}: stays on its place`);
      }
    }
  }
  for (const f of [() => standPose(pose, 3), () => proudPose(pose), () => walkPose(pose, 2, 1, true, 1), () => walkPose(pose, 5, 0.5, false, 1)]) {
    f();
    assert.ok(pose.every(Number.isFinite));
  }
});

test("dance keys: the first ten have a number key; a dance lasts whole rounds of about five seconds or more", () => {
  assert.equal(EMOTES.length, 12);
  assert.deepEqual(EMOTES.map((e) => e.key), ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "", ""]);
  for (const e of EMOTES) {
    const ms = emoteMs(e.id);
    assert.ok(ms >= 4500 && ms <= 12_000, `${e.id}: ${ms} ms`);
    const rounds = ms / 1000 / danceLength(e.id);
    assert.ok(Math.abs(rounds - Math.round(rounds)) < 1e-6);
  }
  assert.equal(cleanEmote("robot"), "robot" satisfies DanceId);
  assert.equal(cleanEmote("<script>"), null);
});

test("links that open the fitting room", () => {
  assert.equal(wantsWardrobe("?wardrobe=1"), "outfit");
  assert.equal(wantsWardrobe("?wardrobe=champions"), "champions");
  assert.equal(wantsWardrobe("?map=1"), null);
});
