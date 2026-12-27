/**
 * What travels between a browser and the rooms relay (tools/cloudflare/wego-rooms.js), and the voice format. Pure
 * functions, unit-tested.
 *
 * Text (JSON): hi/me {name, look, basket, mic, deaf} · dance {dance} · mute {id, on}
 *   back:      in {you, room, seats, people} · join/person {p} · left {id} · dance {id, dance}
 * Bytes: [1, x, y, z, yaw as float32] a step · [2, voice frame]; coming back, the sender's seat is in second place.
 *
 * Voice: 16 kHz, 60 ms a frame, IMA ADPCM (4 bits a sample, 64 kbit/s). Every browser can do it, a frame needs no other
 * frame, and nothing is sent while someone is silent.
 */
import { cleanPose, type Pose } from "./rooms";

export const RATE = 16_000;
export const FRAME = 960;
const HEAD = 3; // first sample (int16) and step index
export const VOICE_BYTES = HEAD + FRAME / 2;

export function packStep(p: Pose): ArrayBuffer {
  const b = new DataView(new ArrayBuffer(17));
  b.setUint8(0, 1);
  p.forEach((v, i) => b.setFloat32(1 + i * 4, v, true));
  return b.buffer as ArrayBuffer;
}

export type Incoming = { kind: "step"; seat: number; pose: Pose } | { kind: "voice"; seat: number; frame: Uint8Array };
export function unpack(data: ArrayBuffer): Incoming | null {
  const bytes = new Uint8Array(data);
  if (bytes[0] === 1 && bytes.length === 18) {
    const b = new DataView(data);
    const pose = cleanPose([0, 1, 2, 3].map((i) => b.getFloat32(2 + i * 4, true)));
    return pose && { kind: "step", seat: bytes[1]!, pose };
  }
  if (bytes[0] === 2 && bytes.length === VOICE_BYTES + 2) return { kind: "voice", seat: bytes[1]!, frame: bytes.subarray(2) };
  return null;
}

const STEPS = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const NEXT = [-1, -1, -1, -1, 2, 4, 6, 8];
const s16 = (v: number) => Math.max(-32768, Math.min(32767, v));
const stepAt = (i: number) => Math.max(0, Math.min(88, i));

/** One frame (FRAME samples, −1…1) as a message for the relay. `state` goes on from frame to frame. */
export function encodeVoice(samples: Float32Array, state: { index: number }): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(1 + VOICE_BYTES);
  out[0] = 2;
  let last = Math.round(s16(samples[0]! * 32767));
  let index = stepAt(state.index);
  new DataView(out.buffer).setInt16(1, last, true);
  out[3] = index;
  for (let i = 0; i < FRAME; i++) {
    const step = STEPS[index]!;
    let diff = Math.round(s16(samples[i]! * 32767)) - last;
    let code = diff < 0 ? 8 : 0;
    diff = Math.abs(diff);
    let change = step >> 3;
    if (diff >= step) { code |= 4; diff -= step; change += step; }
    if (diff >= step >> 1) { code |= 2; diff -= step >> 1; change += step >> 1; }
    if (diff >= step >> 2) { code |= 1; change += step >> 2; }
    last = s16(last + (code & 8 ? -change : change));
    index = stepAt(index + NEXT[code & 7]!);
    out[4 + (i >> 1)]! |= i & 1 ? code << 4 : code;
  }
  state.index = index;
  return out;
}

export function decodeVoice(frame: Uint8Array): Float32Array {
  const out = new Float32Array(FRAME);
  let last = new DataView(frame.buffer, frame.byteOffset).getInt16(0, true);
  let index = stepAt(frame[2]!);
  for (let i = 0; i < FRAME; i++) {
    const code = i & 1 ? frame[HEAD + (i >> 1)]! >> 4 : frame[HEAD + (i >> 1)]! & 15;
    const step = STEPS[index]!;
    let change = step >> 3;
    if (code & 4) change += step;
    if (code & 2) change += step >> 1;
    if (code & 1) change += step >> 2;
    last = s16(last + (code & 8 ? -change : change));
    index = stepAt(index + NEXT[code & 7]!);
    out[i] = last / 32768;
  }
  return out;
}

/**
 * Lets a voice through and holds back the silence of a room. `hear` returns the frames to send now: the one before the
 * first word goes too, so no word starts cut off, and a short pause does not end the talking.
 */
export class Gate {
  private floor = 0.004;
  private open = 0;
  private before: Float32Array | null = null;
  hear(frame: Float32Array): Float32Array[] {
    let sum = 0;
    for (const v of frame) sum += v * v;
    const loud = Math.sqrt(sum / frame.length);
    const speaks = loud > Math.max(0.008, this.floor * 2.6);
    // The quiet of the room is learned quickly downwards and slowly upwards.
    this.floor += (Math.min(loud, 0.03) - this.floor) * (loud < this.floor ? 0.25 : speaks ? 0.002 : 0.03);
    const was = this.open;
    this.open = speaks ? 7 : Math.max(0, was - 1);
    const out = this.open ? (was || !this.before ? [frame] : [this.before, frame]) : [];
    this.before = this.open ? null : frame;
    return out;
  }
}
