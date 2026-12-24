/**
 * Reads the frame table of an MP4 as the landing page's film is written (one H.264 track, index in front, no
 * reordered frames; see ASSET_INVENTORY.md and tests/unit/film.test.ts). Enough to hand single frames to the
 * browser's own decoder; not a general MP4 reader.
 */
export interface FilmSample {
  offset: number;
  size: number;
  /** Can be decoded on its own. */
  key: boolean;
}
export interface FilmIndex {
  /** RFC 6381 name, e.g. avc1.640028. */
  codec: string;
  /** Decoder settings (the avcC box). */
  description: Uint8Array;
  width: number;
  height: number;
  samples: FilmSample[];
}

/** null = the index hasn't arrived completely yet; throws when this isn't such a film. */
export function readFilmIndex(bytes: Uint8Array): FilmIndex | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const name = (at: number) => String.fromCharCode(bytes[at]!, bytes[at + 1]!, bytes[at + 2]!, bytes[at + 3]!);
  let at = 0;
  let moov: [number, number] | null = null;
  while (at + 8 <= bytes.length) {
    const size = view.getUint32(at);
    const type = name(at + 4);
    if (type === "mdat") throw new Error("film: index must come before the pictures");
    if (size < 8) throw new Error("film: unreadable");
    if (type === "moov") {
      if (at + size > bytes.length) return null;
      moov = [at + 8, at + size];
      break;
    }
    at += size;
  }
  if (!moov) return null;

  const box = ([from, to]: [number, number], type: string): [number, number] => {
    for (let p = from; p + 8 <= to; p += view.getUint32(p)) {
      if (name(p + 4) === type) return [p + 8, p + view.getUint32(p)];
      if (view.getUint32(p) < 8) break;
    }
    throw new Error(`film: no ${type}`);
  };
  const stbl = ["trak", "mdia", "minf", "stbl"].reduce(box, moov);
  const u32 = (p: number) => view.getUint32(p);

  const entry = box([box(stbl, "stsd")[0] + 8, box(stbl, "stsd")[1]], "avc1");
  const [d0, d1] = box([entry[0] + 78, entry[1]], "avcC");
  const description = bytes.slice(d0, d1);
  const hex = (n: number) => n.toString(16).padStart(2, "0");

  const stsz = box(stbl, "stsz")[0];
  const same = u32(stsz + 4);
  const count = u32(stsz + 8);
  const stco = box(stbl, "stco")[0];
  const chunks = u32(stco + 4);
  const stsc = box(stbl, "stsc")[0];
  const runs = u32(stsc + 4);
  const stss = box(stbl, "stss")[0];
  const keys = new Set(Array.from({ length: u32(stss + 4) }, (_, i) => u32(stss + 8 + i * 4) - 1));

  const samples: FilmSample[] = [];
  let run = 0;
  for (let c = 1; c <= chunks && samples.length < count; c++) {
    while (run + 1 < runs && u32(stsc + 8 + (run + 1) * 12) <= c) run++;
    let offset = u32(stco + 8 + (c - 1) * 4);
    for (let k = u32(stsc + 8 + run * 12 + 4); k > 0 && samples.length < count; k--) {
      const i = samples.length;
      const size = same || u32(stsz + 12 + i * 4);
      samples.push({ offset, size, key: keys.has(i) });
      offset += size;
    }
  }
  if (samples.length !== count || !samples[0]?.key) throw new Error("film: incomplete index");
  return {
    codec: `avc1.${hex(description[1]!)}${hex(description[2]!)}${hex(description[3]!)}`,
    description,
    width: view.getUint16(entry[0] + 24),
    height: view.getUint16(entry[0] + 26),
    samples,
  };
}
