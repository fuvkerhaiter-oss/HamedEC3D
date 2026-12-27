/**
 * The rooms relay on this computer: runs the real Worker code (tools/cloudflare/wego-rooms.js) behind a tiny WebSocket
 * server, for tests and for trying rooms while developing (`npm run rooms:local`).
 */
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { Duplex } from "node:stream";

/** One end of a connection, as the Worker sees it. */
class LocalSocket {
  attachment: unknown = null;
  pinged: Date | null = null;
  closed = false;
  wire: Duplex | null = null;
  send(data: string | Uint8Array | ArrayBuffer) {
    if (this.closed || !this.wire?.writable) return;
    const body = typeof data === "string" ? Buffer.from(data) : Buffer.from(data as Uint8Array);
    this.frame(typeof data === "string" ? 1 : 2, body);
  }
  frame(op: number, body: Buffer) {
    const head = body.length < 126 ? Buffer.from([0x80 | op, body.length]) : Buffer.from([0x80 | op, 126, body.length >> 8, body.length & 255]);
    this.wire?.write(Buffer.concat([head, body]));
  }
  close(code = 1000) {
    if (this.closed) return;
    this.closed = true;
    this.frame(8, Buffer.from([code >> 8, code & 255]));
    this.wire?.end();
  }
  serializeAttachment(v: unknown) { this.attachment = structuredClone(v); }
  deserializeAttachment() { return structuredClone(this.attachment); }
}

type RoomObject = { fetch: (r: Request) => Response; webSocketMessage: (ws: LocalSocket, m: string | ArrayBuffer) => void; webSocketClose: (ws: LocalSocket) => void };

export async function startRooms(port = 0, origins: string[] = []) {
  const g = globalThis as unknown as Record<string, unknown>;
  // The browser's end only has to lead back to the Worker's end.
  g.WebSocketPair = class {
    1 = new LocalSocket();
    0 = { end: this[1] };
  };
  g.WebSocketRequestResponsePair = class {};
  const RealResponse = globalThis.Response;
  // Node refuses status 101; the Worker answers an accepted connection with it.
  const answer = class extends RealResponse {
    end?: LocalSocket;
    constructor(body: BodyInit | null, init: ResponseInit & { webSocket?: { end: LocalSocket } } = {}) {
      super(body, init.status === 101 ? { status: 200 } : init);
      if (init.status !== 101) return;
      Object.defineProperty(this, "status", { value: 101 });
      this.end = init.webSocket!.end;
    }
  };
  g.Response = answer;
  // @ts-expect-error -- plain JavaScript, as Cloudflare runs it
  const { default: worker, Room } = (await import("../../tools/cloudflare/wego-rooms.js")) as { default: { fetch: (r: Request, env: unknown) => Promise<Response> }; Room: new (ctx: unknown) => RoomObject };

  const rooms = new Map<string, { sockets: LocalSocket[]; object: RoomObject; sleep: () => void }>();
  const owner = new Map<LocalSocket, string>();
  const room = (name: string) => {
    const known = rooms.get(name);
    if (known) return known;
    const sockets: LocalSocket[] = [];
    const ctx = {
      acceptWebSocket: (ws: LocalSocket) => { sockets.push(ws); owner.set(ws, name); },
      getWebSockets: () => sockets.filter((s) => !s.closed),
      setWebSocketAutoResponse: () => {},
      getWebSocketAutoResponseTimestamp: (ws: LocalSocket) => ws.pinged,
    };
    const made = { sockets, object: new Room(ctx), sleep: () => { made.object = new Room(ctx); } };
    rooms.set(name, made);
    return made;
  };
  const server = createServer((_req, res) => res.writeHead(404).end());
  const allowed = () => [...origins, `http://localhost:${(server.address() as AddressInfo).port}`].join(",");
  server.on("upgrade", async (req, wire: Duplex) => {
    const env = { ORIGINS: allowed(), ROOM: { idFromName: (n: string) => n, get: (n: string) => ({ fetch: async (r: Request) => room(n).object.fetch(r) }) } };
    const reply = await worker.fetch(new Request(`http://localhost${req.url}`, { headers: { upgrade: "websocket", origin: req.headers.origin ?? "" } }), env);
    if (reply.status !== 101) return void wire.end(`HTTP/1.1 ${reply.status} No\r\nconnection: close\r\n\r\n`);
    const ws = (reply as InstanceType<typeof answer>).end!;
    ws.wire = wire;
    const key = createHash("sha1").update(`${req.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
    wire.write(`HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\nsec-websocket-accept: ${key}\r\n\r\n`);
    const home = room(owner.get(ws)!);
    const gone = () => {
      if (!ws.closed) { ws.closed = true; home.object.webSocketClose(ws); }
    };
    let rest = Buffer.alloc(0);
    wire.on("data", (chunk: Buffer) => {
      rest = Buffer.concat([rest, chunk]);
      for (;;) {
        if (rest.length < 6) return;
        const short = rest[1]! & 127;
        const at = short === 126 ? 4 : 2;
        const length = short === 126 ? rest.readUInt16BE(2) : short;
        if (short === 127 || rest.length < at + 4 + length) return;
        const mask = rest.subarray(at, at + 4);
        const body = Buffer.from(rest.subarray(at + 4, at + 4 + length).map((b, i) => b ^ mask[i & 3]!));
        const op = rest[0]! & 15;
        rest = rest.subarray(at + 4 + length);
        if (op === 8) { gone(); wire.end(); return; }
        if (op === 1 && body.toString() === "ping") { ws.pinged = new Date(); ws.send("pong"); }
        else if (op === 1) home.object.webSocketMessage(ws, body.toString());
        else if (op === 2) home.object.webSocketMessage(ws, body.buffer.slice(body.byteOffset, body.byteOffset + body.length) as ArrayBuffer);
      }
    });
    wire.on("close", gone);
    wire.on("error", gone);
  });
  await new Promise<void>((done) => server.listen(port, "127.0.0.1", done));
  const at = (server.address() as AddressInfo).port;
  return {
    url: `ws://127.0.0.1:${at}/join`, origin: `http://localhost:${at}`,
    /** The relay goes to sleep and forgets everything it held in memory. */
    sleep: () => rooms.forEach((r) => r.sleep()),
    stop: async () => { rooms.forEach((r) => r.sockets.forEach((s) => s.wire?.destroy())); await new Promise((done) => server.close(done)); g.Response = RealResponse; },
  };
}

if (process.argv[1]?.endsWith("rooms-server.ts")) {
  const r = await startRooms(Number(process.env.ROOMS_PORT ?? 3130), (process.env.ROOMS_ORIGINS ?? "http://localhost:3000").split(","));
  console.log(`Rooms on this computer: ${r.url}`);
}
