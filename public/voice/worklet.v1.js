/**
 * Sound workers of the rooms' voice chat (src/features/store3d/multiplayer/voice.ts). They run beside the 3D picture, so
 * a voice stays smooth while the store is busy. "wego-ear" makes 16 kHz frames of the microphone; "wego-mouth" plays one
 * person's frames, with a small store of sound against an uneven internet.
 */
const RATE = 16000;
const FRAME = 960;

class Ear extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Float32Array(FRAME);
    this.n = 0;
    this.at = 0;
    this.last = 0;
    this.step = sampleRate / RATE;
    // Two gentle low-pass filters at 7 kHz, so nothing folds back into the voice.
    const w = (2 * Math.PI * Math.min(7000, sampleRate * 0.45)) / sampleRate;
    const [cos, alpha] = [Math.cos(w), Math.sin(w) / (2 * 0.7071)];
    const a0 = 1 + alpha;
    this.f = [(1 - cos) / 2 / a0, (1 - cos) / a0, (1 - cos) / 2 / a0, (-2 * cos) / a0, (1 - alpha) / a0];
    this.z = [[0, 0], [0, 0]];
  }
  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input) return true;
    const [b0, b1, b2, a1, a2] = this.f;
    for (let v of input) {
      for (const z of this.z) {
        const y = b0 * v + z[0];
        z[0] = b1 * v - a1 * y + z[1];
        z[1] = b2 * v - a2 * y;
        v = y;
      }
      this.at += 1;
      while (this.at >= this.step) {
        this.at -= this.step;
        this.frame[this.n++] = v + (this.last - v) * Math.min(1, this.at);
        if (this.n === FRAME) {
          this.port.postMessage(this.frame);
          this.n = 0;
        }
      }
      this.last = v;
    }
    return true;
  }
}

const HOLD = RATE * 2;
class Mouth extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ring = new Float32Array(HOLD);
    this.write = 0;
    this.read = 0;
    this.playing = false;
    this.waited = 0;
    this.gain = 0;
    this.step = RATE / sampleRate;
    this.port.onmessage = ({ data }) => {
      for (const v of data) this.ring[this.write++ % HOLD] = v;
      const stored = this.write - this.read;
      // Too far behind (the tab slept, or the internet caught up): go to the newest words.
      if (stored > RATE * 0.65) this.read = this.write - RATE * 0.25;
    };
  }
  process(_inputs, outputs) {
    const out = outputs[0][0];
    const stored = this.write - this.read;
    if (!this.playing) {
      this.waited = stored > 1 ? this.waited + out.length / sampleRate : 0;
      // Start with 180 ms in store, or when that is all there will be.
      if (stored >= RATE * 0.18 || this.waited > 0.22) this.playing = true;
      else return true;
    }
    for (let i = 0; i < out.length; i++) {
      const left = this.write - this.read;
      if (left < 2) {
        this.playing = false;
        this.waited = 0;
        this.gain = 0;
        break;
      }
      const at = Math.floor(this.read);
      const [a, b] = [this.ring[at % HOLD], this.ring[(at + 1) % HOLD]];
      // Fades in and out, so nothing clicks.
      this.gain = Math.min(1, this.gain + 0.01, left / 120);
      out[i] = (a + (b - a) * (this.read - at)) * this.gain;
      this.read += this.step;
    }
    return true;
  }
}

registerProcessor("wego-ear", Ear);
registerProcessor("wego-mouth", Mouth);
