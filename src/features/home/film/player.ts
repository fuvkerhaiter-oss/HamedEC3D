/**
 * Plays the landing page's film by scroll position, forwards and backwards, without the steps of a <video> that has to
 * seek for every picture: frames are decoded ahead of the scroll (WebCodecs), kept for a moment and cross-faded, so
 * even a slow scroll moves on every screen refresh. The film can be watched while it is still downloading, and it is
 * loaded in parts: somebody who leaves at the first picture hasn't downloaded all of it.
 * Browsers without WebCodecs get a <video> that follows as well as it can.
 */
import { framesWanted } from "./glide";
import { readFilmIndex, type FilmIndex } from "./mp4";

/** The film is stored at this pace (only the <video> needs to know). */
const FPS = 24;
/** Bytes asked for at a time. */
const PART = 2_000_000;
/** Until the visitor has seen this many frames, only the next AHEAD frames are loaded; after that, everything. */
const INTERESTED = 120;
const AHEAD = 240;

export interface Film {
  readonly el: HTMLElement;
  /** Frame on screen; −1 = nothing yet. */
  readonly shown: number;
  /** Total frames; 0 = not known yet. */
  readonly count: number;
  /** Shows the (fractional) frame `at`, or the nearest one there is. `speed` in frames per call; `width` = picture size on screen in device pixels. */
  show(at: number, speed: number, width: number): void;
  close(): void;
}

export function openFilm(url: string, frames: number, onFail: () => void): Film {
  const codecs = typeof VideoDecoder === "function" && typeof EncodedVideoChunk === "function" && typeof createImageBitmap === "function" && typeof ReadableStream === "function";
  return codecs ? new DecodedFilm(url, onFail) : new VideoFilm(url, frames, onFail);
}

class DecodedFilm implements Film {
  readonly el = document.createElement("canvas");
  shown = -1;
  count = 0;
  private readonly ctx = this.el.getContext("2d", { alpha: false });
  private readonly stop = new AbortController();
  private data = new Uint8Array(0);
  private got = 0;
  private index: FilmIndex | null = null;
  private keys: number[] = [];
  private decoder: VideoDecoder | null = null;
  /** Last frame given to the decoder in one go; NaN = the next one must be a key picture. */
  private fed = NaN;
  private readonly waiting = new Set<number>();
  private readonly ready = new Map<number, ImageBitmap>();
  private keep: [number, number] = [0, 0];
  private drawn = "";
  private bitmapWidth = 0;
  private stuck = 0;
  private closed = false;
  /** Furthest frame asked for so far. */
  private seen = 0;
  /** Set while the download waits for the visitor to go on. */
  private wake: (() => void) | null = null;

  constructor(url: string, private readonly onFail: () => void) {
    this.load(url).catch((e: unknown) => {
      if (!this.closed && !(e instanceof DOMException && e.name === "AbortError")) this.fail();
    });
  }

  private fail() {
    if (this.closed) return;
    this.close();
    this.onFail();
  }

  private async load(url: string) {
    for (let total = Infinity; this.got < total && !this.closed; ) {
      if (this.enough()) {
        await new Promise<void>((go) => (this.wake = go));
        continue;
      }
      const res = await fetch(url, { signal: this.stop.signal, headers: { Range: `bytes=${this.got}-${this.got + PART - 1}` } });
      if (!res.ok || !res.body) throw new Error(`film: ${res.status}`);
      // 206 = the part; 200 = a server that always sends the whole file, from the start.
      const part = res.status === 206;
      total = Number(part ? res.headers.get("content-range")?.split("/")[1] : res.headers.get("content-length")) || (part ? 0 : 1 << 20);
      if (!total) throw new Error("film: size unknown");
      const before = this.got;
      await this.receive(res.body.getReader(), part ? this.got : 0, total);
      if (!part) break;
      if (this.got === before && !this.closed) throw new Error("film: nothing arrived");
    }
    if (!this.index && !this.closed) throw new Error("film: no index");
  }

  private async receive(reader: ReadableStreamDefaultReader<Uint8Array>, at: number, size: number) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done || this.closed) return;
      if (at + value.length > this.data.length) {
        const more = new Uint8Array(Math.max(size, this.data.length * 2, at + value.length));
        more.set(this.data.subarray(0, this.got));
        this.data = more;
      }
      this.data.set(value, at);
      at += value.length;
      this.got = Math.max(this.got, at);
      if (!this.index) await this.start();
    }
  }

  /** Enough is there for where the visitor is. */
  private enough(): boolean {
    if (!this.index || this.seen >= INTERESTED) return false;
    const s = this.index.samples[Math.min(this.count - 1, AHEAD)]!;
    return s.offset + s.size <= this.got;
  }

  private goOn() {
    const { wake } = this;
    this.wake = null;
    wake?.();
  }

  private async start() {
    const index = readFilmIndex(this.data.subarray(0, this.got));
    if (!index || !this.ctx) return;
    const config: VideoDecoderConfig = { codec: index.codec, codedWidth: index.width, codedHeight: index.height, description: index.description, optimizeForLatency: true };
    if (!(await VideoDecoder.isConfigSupported(config)).supported) throw new Error("film: codec");
    if (this.closed) return;
    this.el.width = index.width;
    this.el.height = index.height;
    this.keys = index.samples.flatMap((s, i) => (s.key ? [i] : []));
    this.decoder = new VideoDecoder({ output: (f) => void this.take(f), error: () => this.fail() });
    this.decoder.configure(config);
    this.index = index;
    this.count = index.samples.length;
  }

  private readonly keyOf = (i: number): number => {
    let lo = 0;
    let hi = this.keys.length - 1;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (this.keys[m]! <= i) lo = m;
      else hi = m - 1;
    }
    return this.keys[lo]!;
  };

  /** A decoded frame: copied (the decoder needs its own few buffers back at once) or dropped if the scroll has moved on. */
  private async take(f: VideoFrame) {
    const i = Math.round(f.timestamp / 1000);
    this.stuck = 0;
    if (this.closed || i < this.keep[0] || i > this.keep[1] || this.ready.has(i)) {
      this.waiting.delete(i);
      f.close();
      return;
    }
    try {
      const w = this.bitmapWidth;
      const small = this.index && w && w < this.index.width * 0.8;
      const picture = await createImageBitmap(f, small ? { resizeWidth: w, resizeHeight: Math.round((w * f.displayHeight) / f.displayWidth), resizeQuality: "medium" } : undefined);
      if (this.closed || i < this.keep[0] || i > this.keep[1]) picture.close();
      else this.ready.set(i, picture);
    } catch {
      this.fail();
    } finally {
      this.waiting.delete(i);
      f.close();
    }
  }

  private feed(i: number) {
    const s = this.index!.samples[i]!;
    this.decoder!.decode(new EncodedVideoChunk({ type: s.key ? "key" : "delta", timestamp: i * 1000, data: this.data.subarray(s.offset, s.offset + s.size) }));
    this.fed = i;
    this.waiting.add(i);
  }

  /** Everything given to the decoder so far must come out now; it starts afresh at a key picture. */
  private flush() {
    this.fed = NaN;
    this.decoder!.flush().catch(() => {});
  }

  show(at: number, speed: number, width: number) {
    const { index, decoder } = this;
    this.seen = Math.max(this.seen, at);
    if (this.wake && !this.enough()) this.goOn();
    if (!index || !decoder || decoder.state !== "configured") return;
    // Only what has been downloaded.
    let last = Math.min(this.count - 1, Math.floor(at) + 160);
    while (last >= 0 && index.samples[last]!.offset + index.samples[last]!.size > this.got) last--;
    if (last < 0) return;
    const p = Math.min(last, Math.max(0, at));
    const a = Math.floor(p);
    this.bitmapWidth = Math.min(index.width, Math.ceil(width / 64) * 64);

    const want = framesWanted(p, speed, last, this.keyOf);
    this.keep = [Math.min(want.from, a) - 2, Math.max(want.to, a) + 2];
    for (const [i, picture] of this.ready) {
      // The picture on screen stays until a better one is there.
      if ((i < this.keep[0] || i > this.keep[1]) && i !== this.shown) {
        picture.close();
        this.ready.delete(i);
      }
    }
    // Work from an earlier place that no longer helps would only hold up the frames needed now.
    if (this.waiting.size > 20 && ![...this.waiting].some((i) => i >= this.keep[0] && i <= this.keep[1])) {
      decoder.reset();
      decoder.configure({ codec: index.codec, codedWidth: index.width, codedHeight: index.height, description: index.description, optimizeForLatency: true });
      this.waiting.clear();
      this.fed = NaN;
    }
    let fedAny = false;
    for (let i = want.from; i <= want.to && this.waiting.size < 40; i++) {
      if (this.ready.has(i) || this.waiting.has(i)) continue;
      if (this.fed !== i - 1) for (let k = this.keyOf(i); k < i; k++) this.feed(k);
      this.feed(i);
      fedAny = true;
    }
    if (fedAny && (speed < 0 || want.keysOnly || this.fed === this.count - 1)) this.flush();
    // Decoders may sit on the newest frames; at rest nothing else would push them out.
    else if (!Number.isNaN(this.fed) && this.waiting.has(a) && ++this.stuck > 8) {
      this.stuck = 0;
      this.flush();
    }
    this.draw(p, a);
  }

  private draw(p: number, a: number) {
    const ctx = this.ctx!;
    const { width, height } = this.el;
    let first = this.ready.get(a);
    let mix = p - a;
    let at = a;
    if (!first) {
      // The nearest there is.
      let best = Infinity;
      for (const [i, picture] of this.ready) if (Math.abs(i - p) < best) [best, first, at] = [Math.abs(i - p), picture, i];
      mix = 0;
      if (!first || (this.shown >= 0 && Math.abs(this.shown - p) <= best)) return;
    }
    const second = mix > 0.03 ? this.ready.get(a + 1) : undefined;
    const now = second ? `${at}+${mix.toFixed(2)}` : `${at}`;
    if (now === this.drawn) return;
    ctx.globalAlpha = 1;
    ctx.drawImage(first, 0, 0, width, height);
    if (second) {
      ctx.globalAlpha = mix;
      ctx.drawImage(second, 0, 0, width, height);
    }
    this.drawn = now;
    this.shown = at + (second ? mix : 0);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.stop.abort();
    this.goOn();
    if (this.decoder && this.decoder.state !== "closed") this.decoder.close();
    this.ready.forEach((b) => b.close());
    this.ready.clear();
    this.data = new Uint8Array(0);
    this.el.remove();
  }
}

class VideoFilm implements Film {
  readonly el = document.createElement("video");
  shown = -1;
  count = 0;
  private readonly stop = new AbortController();
  private url: string | null = null;
  private asked = 0;

  constructor(url: string, private readonly frames: number, private readonly onFail: () => void) {
    const v = this.el;
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.addEventListener("seeked", () => (this.shown = this.asked));
    v.addEventListener("error", () => this.url && this.onFail());
    v.addEventListener("loadeddata", () => {
      // iPhones draw no frame before the film has played once.
      v.play().then(() => v.pause()).catch(() => {}).finally(() => {
        this.count = this.frames;
        this.shown = 0;
      });
    }, { once: true });
    fetch(url, { signal: this.stop.signal })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => (v.src = this.url = URL.createObjectURL(b)))
      .catch(() => !this.stop.signal.aborted && this.onFail());
  }

  show(at: number) {
    const i = Math.round(Math.min(this.count - 1, Math.max(0, at)));
    if (!this.count || this.el.seeking || i === this.asked) return;
    this.asked = i;
    this.el.currentTime = (i + 0.5) / FPS;
  }

  close() {
    this.stop.abort();
    const { url } = this;
    this.url = null;
    this.el.removeAttribute("src");
    this.el.remove();
    if (url) URL.revokeObjectURL(url);
  }
}
