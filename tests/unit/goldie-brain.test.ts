/** The Worker that gives Goldie its free brain must answer our live website and nobody else. */
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { after, before, test } from "node:test";
// @ts-expect-error -- plain JavaScript, runs on Cloudflare
import worker from "../../tools/cloudflare/goldie-brain.js";

const ours = generateKeyPairSync("rsa", { modulusLength: 2048 });
const stranger = generateKeyPairSync("rsa", { modulusLength: 2048 });
const b64 = (v: unknown) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
const now = () => Math.floor(Date.now() / 1000);
const good = () => ({ iss: "https://oidc.vercel.com/team-x", project_id: "prj_x", environment: "production", nbf: now() - 5, exp: now() + 600 });
function token(claims: object, key = ours.privateKey, head: object = { alg: "RS256", kid: "k1" }): string {
  const text = `${b64(head)}.${b64(claims)}`;
  return `${text}.${sign("RSA-SHA256", Buffer.from(text), key).toString("base64url")}`;
}
const realFetch = globalThis.fetch;
before(() => {
  globalThis.fetch = (async (url: string) => {
    assert.match(String(url), /^https:\/\/oidc\.vercel\.com\/(team-x\/)?\.well-known\/jwks$/, "keys come from Vercel only");
    return Response.json({ keys: [{ ...ours.publicKey.export({ format: "jwk" }), kid: "k1" }] });
  }) as typeof fetch;
});
after(() => {
  globalThis.fetch = realFetch;
});

const asked: { model: string; input: Record<string, unknown> }[] = [];
const env = (run?: () => unknown) => ({ MODEL: "@cf/free", VERCEL_TEAM: "team-x", VERCEL_PROJECT: "prj_x", AI: { run: async (model: string, input: Record<string, unknown>) => { asked.push({ model, input }); return run ? run() : "data: [DONE]\n\n"; } } });
const call = (auth: string, e: object = env(), body = JSON.stringify({ model: "@cf/expensive", messages: [{ role: "user", content: "hi" }], max_tokens: 99_999 })) =>
  worker.fetch(new Request("https://w.test/v1/chat/completions", { method: "POST", headers: { authorization: `Bearer ${auth}` }, body }), e) as Promise<Response>;

test("our live website gets an answer, with our model and a sane length whatever it asks for", async () => {
  const r = await call(token(good()));
  assert.equal(r.status, 200);
  assert.equal(asked.at(-1)!.model, "@cf/free");
  assert.equal(asked.at(-1)!.input.max_tokens, 8000);
});

test("everyone else is turned away before the model is asked", async () => {
  const n = asked.length;
  const c = good();
  const none = `${b64({ alg: "none" })}.${b64(c)}.`;
  const [head, , signature] = token(c).split(".");
  const swapped = [head, b64({ ...c, exp: c.exp + 9999 }), signature].join(".");
  for (const [why, t] of Object.entries({
    nothing: "", nonsense: "a.b.c", "no signature": none, "changed text": swapped, "strange key": token(c, stranger.privateKey), "other project": token({ ...c, project_id: "prj_y" }),
    "other team": token({ ...c, iss: "https://oidc.vercel.com/team-y" }), "own issuer": token({ ...c, iss: "https://evil.example" }), preview: token({ ...c, environment: "preview" }), expired: token({ ...c, exp: now() - 1 }),
    "no end": token({ ...c, exp: undefined }), "unknown key": token(c, ours.privateKey, { alg: "RS256", kid: "k2" }), "test password when there is none": "undefined",
  })) assert.equal((await call(t)).status, 401, why);
  assert.equal(asked.length, n);
  assert.equal((await worker.fetch(new Request("https://w.test/"), env())).status, 404);
});

test("the end of the free day is told apart from a busy moment", async () => {
  const fail = (m: string) => env(() => { throw new Error(m); });
  const used = await call(token(good()), fail("3036: You have used up your daily free allocation of 10,000 neurons."));
  assert.deepEqual([used.status, ((await used.json()) as { error: { type: string } }).error.type], [402, "daily_free_part_used"]);
  assert.equal((await call(token(good()), fail("3040: Capacity temporarily exceeded"))).status, 429);
  assert.equal((await call(token(good()), fail("5028: model was deprecated on 2026-11-20"))).status, 410);
  assert.equal((await call(token(good()), env(), "x".repeat(600_001))).status, 413);
});
