/**
 * The rooms of the 3D store: a small Worker in the shop's own Cloudflare account. Everyone in a room talks to it, never
 * to each other, so nobody learns another person's internet address, and it works on every network. It passes on where
 * people walk, what they wear and dance, and their voices. Nothing is stored, logged or recorded.
 *
 * One Durable Object ("Room") per room with 20 seats; the first room with a free seat is taken. It sleeps while nobody
 * moves (hibernation), so what it knows about a person travels with their connection (the attachment).
 *
 * Free plan: 100,000 requests a day, 20 messages count as one. After that rooms rest until midnight UTC; it can't cost
 * money without an upgrade. Settings (bindings): ROOM, and ORIGINS (the websites that may connect).
 * Messages: see src/features/store3d/multiplayer/wire.ts. Deploy: see "Rooms" in ARCHITECTURE.md.
 */
export const SEATS = 20;
const ROOMS = 40;
const MAX_TEXT = 6000;
const MAX_BYTES = 1200;
/** A person who sends more than this is slowed down (walking and talking is about 25 a second). */
const PER_SECOND = 45;
const SILENT_MS = 80_000; // no sign of life (the browser sends one every 25 s)
const POSE = 1;
const VOICE = 2;

const text = (v, max) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, max) : "");
/** Small plain data from a browser; the other browsers check it again before they use it. */
const small = (v, max) => (v && typeof v === "object" && JSON.stringify(v).length <= max ? v : null);

export class Room {
  constructor(ctx) {
    this.ctx = ctx;
    this.people = new Map();
    this.pace = new Map();
    this.poses = new Map();
    this.swept = 0;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    for (const ws of ctx.getWebSockets()) {
      const p = ws.deserializeAttachment();
      if (p) this.people.set(ws, p);
    }
  }

  fetch(req) {
    this.sweep();
    const taken = new Set([...this.people.values()].map((p) => p.slot));
    if (taken.size >= SEATS) return new Response("full", { status: 409 });
    let slot = 0;
    while (taken.has(slot)) slot++;
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    this.people.set(server, { id: crypto.randomUUID(), slot, room: Number(req.headers.get("x-room")) || 1, at: Date.now(), here: false, name: "Shopper", look: null, basket: [], mic: false, deaf: false, mutes: 0, silenced: false });
    this.keep(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  keep(ws) {
    ws.serializeAttachment(this.people.get(ws));
  }

  /** What the others may know about a person. */
  card(p) {
    const { id, slot, name, look, basket, mic, silenced } = p;
    return { id, slot, name, look, basket, mic, silenced };
  }

  send(ws, data) {
    try {
      ws.send(data);
    } catch {
      /* it is closing; webSocketClose tidies up */
    }
  }

  tell(message, except) {
    const data = JSON.stringify(message);
    for (const [ws, p] of this.people) if (ws !== except && p.here) this.send(ws, data);
  }

  /** Gives back the seats of people whose connection died without a word. */
  sweep() {
    const now = Date.now();
    if (now - this.swept < 10_000) return;
    this.swept = now;
    for (const [ws, p] of [...this.people]) {
      const alive = Math.max(p.at, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0);
      if (now - alive > (p.here ? SILENT_MS : 15_000)) this.leave(ws, 4001);
    }
  }

  tooFast(ws) {
    const now = Date.now();
    const pace = this.pace.get(ws) ?? { left: PER_SECOND * 2, at: now, over: 0 };
    pace.left = Math.min(PER_SECOND * 2, pace.left + ((now - pace.at) / 1000) * PER_SECOND) - 1;
    pace.at = now;
    this.pace.set(ws, pace);
    if (pace.left >= 0) return false;
    if (++pace.over > 600) this.leave(ws, 4008);
    return true;
  }

  webSocketMessage(ws, message) {
    const p = this.people.get(ws);
    if (!p || this.tooFast(ws)) return;
    if (typeof message !== "string") return this.pass(ws, p, new Uint8Array(message));
    if (message.length > MAX_TEXT) return;
    let m;
    try {
      m = JSON.parse(message);
    } catch {
      return;
    }
    if (!m || typeof m !== "object") return;
    if (m.t === "hi" || (m.t === "me" && p.here)) {
      if ("name" in m) p.name = text(m.name, 20) || "Shopper";
      if ("look" in m) p.look = small(m.look, 500);
      if ("basket" in m) p.basket = (Array.isArray(m.basket) && small(m.basket, 4000)) || [];
      if ("mic" in m) p.mic = m.mic === true;
      if ("deaf" in m) p.deaf = m.deaf === true;
      const isNew = !p.here;
      p.here = true;
      this.keep(ws);
      if (isNew) {
        const people = [...this.people].filter(([other, o]) => other !== ws && o.here);
        this.send(ws, JSON.stringify({ t: "in", you: p.id, room: p.room, seats: SEATS, people: people.map(([, o]) => this.card(o)) }));
        for (const [other] of people) if (this.poses.has(other)) this.send(ws, this.poses.get(other));
      }
      this.tell({ t: isNew ? "join" : "person", p: this.card(p) }, ws);
    } else if (!p.here) {
      return;
    } else if (m.t === "dance") {
      this.tell({ t: "dance", id: p.id, dance: text(m.dance, 24) || null }, ws);
    } else if (m.t === "mute") {
      const other = [...this.people.values()].find((o) => o.id === m.id);
      if (!other || other === p) return;
      p.mutes = m.on === true ? p.mutes | (1 << other.slot) : p.mutes & ~(1 << other.slot);
      this.keep(ws);
      this.judge();
    }
    this.sweep();
  }

  /** Someone whom more than half of the others (and at least two) have muted is not passed on to anyone any more. */
  judge() {
    const here = [...this.people].filter(([, p]) => p.here);
    for (const [ws, p] of here) {
      const votes = here.filter(([, o]) => o !== p && o.mutes & (1 << p.slot)).length;
      const silenced = votes >= 2 && votes * 2 > here.length - 1;
      if (silenced === p.silenced) continue;
      p.silenced = silenced;
      this.keep(ws);
      this.tell({ t: "person", p: this.card(p) });
    }
  }

  /** Steps and voices: the same bytes with the sender's seat in second place. */
  pass(ws, p, data) {
    const kind = data[0];
    if (!p.here || data.length > MAX_BYTES || (kind !== POSE && kind !== VOICE)) return;
    if (kind === POSE ? data.length !== 17 : !p.mic || p.silenced) return;
    const out = new Uint8Array(data.length + 1);
    out[0] = kind;
    out[1] = p.slot;
    out.set(data.subarray(1), 2);
    if (kind === POSE) this.poses.set(ws, out);
    for (const [other, o] of this.people) {
      if (other === ws || !o.here || (kind === VOICE && (o.deaf || o.mutes & (1 << p.slot)))) continue;
      this.send(other, out);
    }
  }

  leave(ws, code) {
    const p = this.people.get(ws);
    if (!p) return;
    this.people.delete(ws);
    this.pace.delete(ws);
    this.poses.delete(ws);
    try {
      ws.close(code ?? 1000);
    } catch {
      /* already closed */
    }
    // The next person in this seat starts without anyone having muted them.
    for (const [other, o] of this.people) {
      if (!(o.mutes & (1 << p.slot))) continue;
      o.mutes &= ~(1 << p.slot);
      this.keep(other);
    }
    if (p.here) this.tell({ t: "left", id: p.id });
    this.judge();
  }

  webSocketClose(ws) {
    this.leave(ws);
  }

  webSocketError(ws) {
    this.leave(ws, 1011);
  }
}

/** Rooms that were full a moment ago are not asked again right away. */
const full = new Map();

const worker = {
  async fetch(req, env) {
    if (new URL(req.url).pathname !== "/join") return new Response("Nothing here.", { status: 404 });
    if (req.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("Only for the 3D store.", { status: 426 });
    if (!env.ORIGINS.split(",").includes(req.headers.get("origin") ?? "")) return new Response("Only for the 3D store.", { status: 403 });
    for (let n = 1; n <= ROOMS; n++) {
      if ((full.get(n) ?? 0) > Date.now()) continue;
      const headers = new Headers(req.headers);
      headers.set("x-room", String(n));
      const answer = await env.ROOM.get(env.ROOM.idFromName(`room-${n}`)).fetch(new Request(req, { headers }));
      if (answer.status !== 409) return answer;
      full.set(n, Date.now() + 3000);
    }
    return new Response("Every room is full.", { status: 503 });
  },
};
export default worker;
