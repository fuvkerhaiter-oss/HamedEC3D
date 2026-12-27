import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { cleanLook, DEFAULT_LOOK } from "../../src/lib/club/wardrobe";
import { BASKET_MAX, cleanBasket, cleanName, cleanPose, packBasket, roomsUrl } from "../../src/features/store3d/multiplayer/rooms";
import { decodeVoice, encodeVoice, FRAME, Gate, packStep, RATE, unpack } from "../../src/features/store3d/multiplayer/wire";
import { startRooms } from "../helpers/rooms-server";

test("rooms: what other people send is cleaned", () => {
  assert.equal(cleanName("  <b>Happy\u0007  Panda</b> "), "bHappy Panda/b");
  assert.equal(cleanName(42), "Shopper");
  assert.equal(cleanName("x".repeat(50)).length, 20);
  assert.deepEqual(cleanLook({ outfit: "<b>", hat: 7, color: "red", skin: 99 }), { ...DEFAULT_LOOK });
  assert.deepEqual(cleanPose([1, 2, 3, 0.5]), [1, 2, 3, 0.5]);
  assert.equal(cleanPose([1, 2, "x", 0]), null);
  assert.equal(cleanPose([1e9, 0, 0, 0]), null);
  const ids = ["a", "a", "b", "a"];
  assert.deepEqual(packBasket(ids), [["a", 2], ["b", 1], ["a", 1]]);
  assert.deepEqual(cleanBasket(packBasket(ids)), ids);
  assert.deepEqual(cleanBasket([["<script>", 3], ["ok", -2], ["x", "2"], 5, null]), ["x", "x"]);
  assert.equal(cleanBasket([["p", 1e9]]).length, BASKET_MAX);
});

test("rooms: the live website uses the relay, other places only when told", () => {
  assert.match(roomsUrl("www.wegoshiiip.com", undefined, undefined)!, /^wss:\/\/wego-rooms\./);
  assert.equal(roomsUrl("www.wegoshiiip.com", undefined, "off"), null);
  assert.equal(roomsUrl("localhost", undefined, undefined), null);
  assert.equal(roomsUrl("localhost", "ws://127.0.0.1:3130/join", undefined), "ws://127.0.0.1:3130/join");
  assert.equal(roomsUrl("evilwegoshiiip.com", undefined, undefined), null);
});

const tone = (hz: number, from = 0, loud = 0.4) => Float32Array.from({ length: FRAME }, (_, i) => Math.sin(((from + i) / RATE) * 2 * Math.PI * hz) * loud);

test("voice: a word sounds the same on the other side, in an eighth of the space", () => {
  const state = { index: 0 };
  let noise = 0;
  let signal = 0;
  for (let n = 0; n < 5; n++) {
    const said = tone(440, n * FRAME);
    const packed = encodeVoice(said, state);
    assert.equal(packed.length, 484);
    const back = unpack(Uint8Array.from([2, 7, ...packed.subarray(1)]).buffer);
    assert.ok(back?.kind === "voice" && back.seat === 7);
    const heard = decodeVoice(back.frame);
    if (n) said.forEach((v, i) => { noise += (v - heard[i]!) ** 2; signal += v * v; });
  }
  assert.ok(10 * Math.log10(signal / noise) > 25, `clear enough: ${(10 * Math.log10(signal / noise)).toFixed(1)} dB`);
  assert.equal(unpack(new Uint8Array(30).buffer), null);
});

test("voice: silence is not sent, a pause between words is", () => {
  const gate = new Gate();
  const hush = () => Float32Array.from({ length: FRAME }, () => (Math.random() - 0.5) * 0.004);
  let sent = 0;
  for (let i = 0; i < 40; i++) sent += gate.hear(hush()).length;
  assert.equal(sent, 0, "a quiet room costs nothing");
  assert.equal(gate.hear(tone(300)).length, 2, "the moment before the first word goes too");
  assert.equal(gate.hear(hush()).length, 1);
  for (let i = 0; i < 12; i++) gate.hear(hush());
  assert.equal(gate.hear(hush()).length, 0);
});

// ── the relay itself (tools/cloudflare/wego-rooms.js)

let relay: Awaited<ReturnType<typeof startRooms>>;
const open: WebSocket[] = [];
before(async () => { relay = await startRooms(); });
after(async () => { open.forEach((s) => s.close()); await relay.stop(); });

type Msg = { t: string; p?: { id: string; name: string; slot: number; mic: boolean; silenced: boolean }; id?: string; you?: string; room?: number; seats?: number; people?: { id: string; name: string; slot: number }[]; dance?: string };
interface Guest { ws: WebSocket; got: Msg[]; bytes: ArrayBuffer[]; id: string; say: (m: object) => void; until: (ok: () => boolean) => Promise<void> }
const connect = (origin = relay.origin) => new WebSocket(relay.url, { headers: { origin } } as unknown as string[]);
async function guest(name: string, more: object = {}): Promise<Guest> {
  const ws = connect();
  ws.binaryType = "arraybuffer";
  open.push(ws);
  const g: Guest = {
    ws, got: [], bytes: [], id: "", say: (m) => ws.send(JSON.stringify(m)),
    until: async (ok) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(ok(), `waited in vain (${name})`); },
  };
  ws.onmessage = (e) => { if (typeof e.data !== "string") g.bytes.push(e.data as ArrayBuffer); else if (e.data !== "pong") g.got.push(JSON.parse(e.data) as Msg); };
  await new Promise((done, no) => { ws.onopen = done; ws.onerror = no; });
  g.say({ t: "hi", name, look: { avatar: "man" }, basket: [["p1", 2]], mic: false, ...more });
  await g.until(() => g.got.some((m) => m.t === "in"));
  g.id = g.got.find((m) => m.t === "in")!.you!;
  return g;
}
const bye = async (...gs: Guest[]) => { gs.forEach((g) => g.ws.close()); await new Promise((r) => setTimeout(r, 60)); };

test("relay: 20 people fit into a room, the next one opens room 2, a free seat is taken again", async () => {
  const all: Guest[] = [];
  for (let i = 0; i < 20; i++) all.push(await guest(`G${i}`));
  const last = all[19]!.got[0]!;
  assert.deepEqual([last.room, last.seats, last.people!.length], [1, 20, 19]);
  assert.equal(new Set(last.people!.map((p) => p.slot)).size, 19);
  await all[0]!.until(() => all[0]!.got.filter((m) => m.t === "join").length === 19);
  const extra = await guest("Late");
  assert.deepEqual([extra.got[0]!.room, extra.got[0]!.people!.length], [2, 0]);
  await bye(all[5]!);
  await all[0]!.until(() => all[0]!.got.some((m) => m.t === "left" && m.id === all[5]!.id));
  await new Promise((r) => setTimeout(r, 3100)); // a full room is asked again after 3 s
  const back = await guest("Back");
  assert.equal(back.got[0]!.room, 1);
  await bye(back, extra, ...all);
});

test("relay: steps, dances, voices and mute; also after it slept", async () => {
  const [ann, bob, cem] = [await guest("Ann <b>"), await guest("Bob"), await guest("Cem")];
  assert.equal(cem.got[0]!.people![0]!.name, "Ann b");
  ann.ws.send(packStep([1, 1.6, -3, 0.5]));
  await bob.until(() => bob.bytes.length === 1);
  const step = unpack(bob.bytes[0]!);
  assert.ok(step?.kind === "step" && step.seat === 0 && step.pose[2] === -3);
  const dan = await guest("Dan");
  await dan.until(() => dan.bytes.length === 1); // someone new sees where the others stand
  ann.say({ t: "dance", dance: "floss" });
  await bob.until(() => bob.got.some((m) => m.t === "dance" && m.dance === "floss" && m.id === ann.id));

  const word = encodeVoice(tone(300), { index: 0 });
  const heard = async (g: Guest) => { g.bytes.length = 0; ann.ws.send(word); await new Promise((r) => setTimeout(r, 60)); return g.bytes.length; };
  assert.equal(await heard(bob), 0, "nothing passes while the microphone is off");
  ann.say({ t: "me", mic: true });
  await bob.until(() => bob.got.some((m) => m.t === "person" && m.p!.mic));
  assert.equal(await heard(bob), 1);
  relay.sleep();
  assert.equal(await heard(bob), 1, "a relay that slept still knows everyone");
  bob.say({ t: "mute", id: ann.id, on: true });
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(await heard(bob), 0, "muted for Bob");
  assert.equal(await heard(cem), 1, "not for Cem");
  cem.say({ t: "mute", id: ann.id, on: true });
  await dan.until(() => dan.got.some((m) => m.t === "person" && m.p!.silenced));
  assert.equal(await heard(dan), 0, "muted by most people: nobody has to hear it");
  cem.say({ t: "mute", id: ann.id, on: false });
  await dan.until(() => dan.got.at(-1)!.p?.silenced === false);
  assert.equal(await heard(dan), 1);
  dan.say({ t: "me", deaf: true });
  await new Promise((r) => setTimeout(r, 40));
  assert.equal(await heard(dan), 0, "Dan turned all voices off");
  await bye(ann, bob, cem, dan);
});

test("relay: only our website, and nonsense does no harm", async () => {
  await assert.rejects(new Promise((done, no) => { const ws = connect("https://evil.example"); ws.onopen = done; ws.onerror = () => no(new Error("refused")); }), /refused/);
  const [a, b] = [await guest("A"), await guest("B")];
  for (const x of ["{", "[]", "null", '{"t":"mute"}', '{"t":"me","look":"x","basket":{}}', "x".repeat(9000)]) a.ws.send(x);
  a.ws.send(new Uint8Array([9, 9, 9]));
  a.ws.send(new Uint8Array(5000));
  b.bytes.length = 0;
  for (let i = 0; i < 400; i++) a.ws.send(packStep([i, 1, 1, 1]));
  a.say({ t: "dance", dance: "x" });
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(b.bytes.length >= 80 && b.bytes.length < 130, `a flood is slowed down (${b.bytes.length})`);
  await bye(a, b);
});
