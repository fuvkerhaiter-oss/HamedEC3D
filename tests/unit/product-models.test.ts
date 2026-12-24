/** 3D product models: which files are accepted, and how they stand on the shelf. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { modelSpots, shelfScale } from "../../src/features/store3d/shelf/shelf-models";
import { inspectGlb, MAX_MODEL_BYTES, ModelError } from "../../src/lib/media/glb";

const cube = { asset: { version: "2.0" }, buffers: [{ byteLength: 4 }], accessors: [{ count: 8 }, { count: 36 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }], nodes: [{ mesh: 0 }] };
function glb(json: unknown): Uint8Array {
  let text = JSON.stringify(json);
  text += " ".repeat((4 - (text.length % 4)) % 4);
  const out = new Uint8Array(12 + 8 + text.length + 8 + 4);
  const v = new DataView(out.buffer);
  [0x46546c67, 2, out.length, text.length, 0x4e4f534a].forEach((n, i) => v.setUint32(i * 4, n, true));
  out.set(new TextEncoder().encode(text), 20);
  v.setUint32(20 + text.length, 4, true);
  v.setUint32(24 + text.length, 0x004e4942, true);
  return out;
}

test("a self-contained glTF 2.0 file is accepted and its triangles are counted per use", () => {
  assert.deepEqual(inspectGlb(glb(cube)), { bytes: glb(cube).length, triangles: 12, images: 0 });
  assert.equal(inspectGlb(glb({ ...cube, nodes: [{ mesh: 0 }, { mesh: 0 }] })).triangles, 24);
  const real = readFileSync("public/models/props/trolley.opt.glb");
  assert.ok(inspectGlb(real).triangles > 100, "the project's own compressed models are readable");
});

test("files that are broken, link elsewhere, are empty or too heavy are refused", () => {
  const bad = (json: unknown, why: RegExp) => assert.throws(() => inspectGlb(glb(json)), (e) => e instanceof ModelError && why.test(e.message));
  assert.throws(() => inspectGlb(new TextEncoder().encode("<html>not a model at all</html>")), ModelError);
  assert.throws(() => inspectGlb(glb(cube).slice(0, -2)), /incomplete/);
  assert.throws(() => inspectGlb(new Uint8Array(MAX_MODEL_BYTES + 1)), /larger/);
  bad({ ...cube, asset: { version: "1.0" } }, /2\.0/);
  bad({ ...cube, images: [{ uri: "https://example.com/spy.png" }] }, /points to other files/);
  bad({ ...cube, buffers: [{ uri: "data.bin" }] }, /points to other files/);
  bad({ ...cube, images: [{ mimeType: "image/svg+xml" }] }, /picture type/);
  bad({ ...cube, extensionsRequired: ["KHR_texture_basisu"] }, /can't read/);
  bad({ ...cube, nodes: [] }, /no 3D shape/);
  bad({ ...cube, accessors: [{ count: 8 }, { count: 900_000 }] }, /triangles/);
});

const run = { position: [0, 1, 0] as [number, number, number], rotationY: 0, length: 1, depth: 0.4 };
test("models stand in one row at their real size, inside their stretch of shelf", () => {
  assert.equal(shelfScale({ x: 0.2, y: 0.25, z: 0.2 }, 0.25, [run]), 1);
  assert.ok(shelfScale({ x: 0.5, y: 1, z: 0.5 }, 1, [run]) <= 0.38, "a one-metre product is shown smaller to fit the shelf");
  assert.equal(shelfScale({ x: 2, y: 0.2, z: 0.2 }, 0.2, [run]), 0.5);
  const spots = modelSpots([run, run], 0.2, 0.2, 5_000, 160_000);
  assert.equal(spots.length, 8);
  for (const s of spots) assert.ok(Math.abs(s.along) + 0.1 <= 0.5 + 1e-9 && s.into === 0.1);
  assert.equal(modelSpots([run, run], 0.2, 0.2, 80_000, 160_000).length, 2, "heavy models: fewer of them");
  assert.equal(modelSpots([run], 5, 0.2, 5_000, 160_000).length, 1);
});
