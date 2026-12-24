/** The landing page's film: the files on disk suit the player (index in front, no reordered frames), and the camera's glide. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { framesWanted, glide } from "../../src/features/home/film/glide";
import { readFilmIndex } from "../../src/features/home/film/mp4";

const film = (kind: string) => new Uint8Array(readFileSync(`public/video/mall-walk-${kind}.mp4`));

for (const [kind, w, h, mb] of [["wide", 1600, 900, 11], ["tall", 720, 1280, 5.5]] as const) {
  test(`film ${kind}: every frame can be found while the file is still arriving`, () => {
    const bytes = film(kind);
    assert.ok(bytes.length < mb * 1e6, `${(bytes.length / 1e6).toFixed(1)} MB is more than a visitor should load`);
    // The first 64 kB are enough to start.
    const index = readFilmIndex(bytes.subarray(0, 65536));
    assert.ok(index);
    assert.equal(readFilmIndex(bytes.subarray(0, 40)), null);
    assert.match(index.codec, /^avc1\.[0-9a-f]{6}$/);
    assert.deepEqual([index.width, index.height, index.samples.length], [w, h, 720]);
    let end = 0;
    index.samples.forEach((s, i) => {
      // One after the other, each starting with the length of its first part.
      assert.ok(s.offset >= end && s.offset + s.size <= bytes.length, `frame ${i}`);
      const first = new DataView(bytes.buffer, bytes.byteOffset + s.offset).getUint32(0);
      assert.ok(first > 0 && first + 4 <= s.size, `frame ${i}`);
      end = s.offset + s.size;
      // A stand-alone picture at least every 20 frames, or scrolling back would stutter.
      if (i % 20 === 0) assert.ok(s.key, `frame ${i}`);
    });
    // "ctts" lists reordered frames; the player shows frames in file order.
    assert.equal(Buffer.from(bytes.subarray(0, index.samples[0]!.offset)).includes("ctts"), false);
  });
}

test("the reader refuses files it can't play", () => {
  const box = (type: string, size = 8) => Buffer.concat([Buffer.from([0, 0, 0, size]), Buffer.from(type), Buffer.alloc(size - 8)]);
  assert.throws(() => readFilmIndex(new Uint8Array(Buffer.concat([box("ftyp", 16), box("mdat", 16)]))), /index/);
  assert.throws(() => readFilmIndex(new Uint8Array(Buffer.concat([box("ftyp", 16), box("moov", 16)]))));
});

test("the glide arrives exactly, without overshooting, whatever the screen's pace", () => {
  const ends = [30, 60, 144].map((fps) => {
    const g = { at: 0, speed: 0 };
    let half = 0;
    for (let i = 0; i < fps * 3; i++) {
      const before = g.at;
      glide(g, 100, 1 / fps, 10, 0.03);
      assert.ok(g.at >= before && g.at <= 100);
      if (i === fps / 2 - 1) half = g.at;
    }
    assert.deepEqual(g, { at: 100, speed: 0 });
    return half;
  });
  for (const h of ends) assert.ok(Math.abs(h - ends[0]!) < 0.01, "same path at 30 and 144 pictures a second");
});

test("frames are fetched where the scroll is heading", () => {
  const key = (i: number) => i - (i % 20);
  assert.deepEqual(framesWanted(100.4, 0, 719, key), { from: 100, to: 105, keysOnly: false });
  assert.ok(framesWanted(100, 3, 719, key).to > 110);
  assert.equal(framesWanted(718.5, 3, 719, key).to, 719);
  assert.deepEqual(framesWanted(110, -0.5, 719, key), { from: 100, to: 111, keysOnly: false });
  assert.equal(framesWanted(102, -0.5, 719, key).from, 80);
  assert.equal(framesWanted(5, -3, 719, key).from, 0);
  assert.deepEqual(framesWanted(333, 40, 719, key), { from: 320, to: 320, keysOnly: true });
});
