"use client";

/**
 * The sound of a room: my microphone as small frames, and every other person's voice from where they stand (closer =
 * louder, but nobody in the room goes silent). The work is done in public/voice/worklet.v1.js, beside the 3D picture.
 */
import { decodeVoice, FRAME } from "./wire";

interface Speaker { mouth: AudioWorkletNode; ear: AnalyserNode; buf: Uint8Array<ArrayBuffer>; panner: PannerNode; at: number }

let ctx: AudioContext | null = null;
let ready: Promise<void> | null = null;
let loaded = false;
const speakers = new Map<string, Speaker>();
const places = new Map<string, [number, number, number]>();
const here: [number, number, number] = [0, 1.6, 0];

/** Call inside a click or tap: browsers (iPhones especially) only start sound after one. */
export function unlockVoiceAudio(): void {
  if (!ctx) {
    if (typeof AudioContext === "undefined" || typeof AudioWorkletNode === "undefined") return;
    ctx = new AudioContext({ latencyHint: "interactive" });
    ready = ctx.audioWorklet.addModule("/voice/worklet.v1.js").then(() => void (loaded = true));
    ready.catch(() => {});
  }
  if (ctx.state !== "running") ctx.resume().catch(() => {});
}

export function stopVoices(): void {
  for (const id of [...speakers.keys()]) dropVoice(id);
  places.clear();
}

export function dropVoice(id: string): void {
  const s = speakers.get(id);
  speakers.delete(id);
  s?.mouth.disconnect();
  s?.panner.disconnect();
}

/** A moment of someone's voice has arrived. */
export function hearVoice(id: string, frame: Uint8Array): void {
  if (!ctx || !loaded || ctx.state !== "running") return;
  let s = speakers.get(id);
  if (!s) {
    const mouth = new AudioWorkletNode(ctx, "wego-mouth", { numberOfInputs: 0, outputChannelCount: [1] });
    const ear = new AnalyserNode(ctx, { fftSize: 256 });
    const [x, y, z] = places.get(id) ?? here;
    const panner = new PannerNode(ctx, { panningModel: "HRTF", distanceModel: "inverse", refDistance: 3, maxDistance: 30, rolloffFactor: 0.35, positionX: x, positionY: y, positionZ: z });
    mouth.connect(ear);
    mouth.connect(panner).connect(ctx.destination);
    s = { mouth, ear, buf: new Uint8Array(new ArrayBuffer(256)), panner, at: 0 };
    speakers.set(id, s);
  }
  s.at = performance.now();
  const sound = decodeVoice(frame);
  s.mouth.port.postMessage(sound, [sound.buffer]);
}

const glide = (p: AudioParam | undefined, v: number) => p?.setTargetAtTime(v, ctx!.currentTime, 0.05);

export function setListener(x: number, y: number, z: number, fx: number, fz: number): void {
  here[0] = x; here[1] = y; here[2] = z;
  if (!ctx || !speakers.size) return;
  const l = ctx.listener;
  if (l.positionX) {
    glide(l.positionX, x); glide(l.positionY, y); glide(l.positionZ, z);
    glide(l.forwardX, fx); glide(l.forwardZ, fz);
  } else {
    l.setPosition(x, y, z);
    l.setOrientation(fx, 0, fz, 0, 1, 0);
  }
}

export function setVoicePosition(id: string, x: number, y: number, z: number): void {
  const at = places.get(id);
  if (at) { at[0] = x; at[1] = y; at[2] = z; } else places.set(id, [x, y, z]);
  const s = speakers.get(id);
  if (!s || !ctx) return;
  glide(s.panner.positionX, x); glide(s.panner.positionY, y); glide(s.panner.positionZ, z);
}

/** 0..1: how loud someone speaks right now (the ring under them, the list of people). */
export function voiceLevel(id: string): number {
  const s = speakers.get(id);
  if (!s || performance.now() - s.at > 700) return 0;
  s.ear.getByteTimeDomainData(s.buf);
  let sum = 0;
  for (const v of s.buf) sum += ((v - 128) / 128) ** 2;
  return Math.min(1, Math.sqrt(sum / s.buf.length) * 6);
}

// ── my microphone

export interface Mic { stop: () => void }

const REASONS: Record<string, string> = {
  NotFoundError: "No microphone found. Connect one and try again.",
  NotReadableError: "Your microphone is busy in another app.",
  NotAllowedError: "Your browser blocks the microphone. Allow it in the site settings to talk.",
};
export const micErrorMessage = (err: unknown): string => REASONS[err instanceof Error ? err.name : ""] ?? "The microphone couldn't start. Please try again.";

/** Opens the microphone. `heard` gets frames of 60 ms; `ended` is called when the device goes away. */
export async function openMic(heard: (frame: Float32Array) => void, ended: () => void): Promise<Mic> {
  unlockVoiceAudio();
  if (!ctx || !ready || !navigator.mediaDevices?.getUserMedia) throw new Error("not possible here");
  const wanted: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };
  const stream = await navigator.mediaDevices.getUserMedia({ audio: wanted }).catch((e: Error) => {
    if (e.name === "OverconstrainedError") return navigator.mediaDevices.getUserMedia({ audio: true });
    throw e;
  });
  await ready;
  const source = ctx.createMediaStreamSource(stream);
  const ear = new AudioWorkletNode(ctx, "wego-ear", { outputChannelCount: [1], channelCount: 1, channelCountMode: "explicit" });
  ear.port.onmessage = (e: MessageEvent<Float32Array>) => e.data.length === FRAME && heard(e.data);
  source.connect(ear).connect(ctx.destination); // it gives out silence; some browsers only run what leads somewhere
  const stop = () => {
    ear.port.onmessage = null;
    source.disconnect();
    ear.disconnect();
    for (const t of stream.getTracks()) { t.onended = null; t.stop(); }
  };
  for (const t of stream.getTracks()) t.onended = () => { stop(); ended(); };
  return { stop };
}
