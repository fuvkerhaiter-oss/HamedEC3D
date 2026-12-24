/** 3D product models end to end: storage file, catalog entry (product page and shelf), replacement and removal. */
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { deleteModel, saveModel, setModelHeight } from "../../src/lib/admin/services/models";
import { loadCatalogSql } from "../../src/lib/catalog/sql-source";
import { ModelError } from "../../src/lib/media/glb";
import { getMediaStorage, type MediaStorage } from "../../src/lib/media/storage";
import { makeAdmin, startTestDb, type TestDb } from "./helpers";

let t: TestDb;
let admin: Awaited<ReturnType<typeof makeAdmin>>;
let storage: MediaStorage;
let dir: string;
let id: string;
const glb = readFileSync("public/models/props/trolley.opt.glb");
const files = () => readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith(".glb"));
const asset = async () => (await loadCatalogSql(t.sql, "")).products.find((p) => p.id === id)!.asset;

before(async () => {
  t = await startTestDb("models");
  admin = await makeAdmin(t.sql, "PRODUCT_MANAGER", "pm-models@test.local");
  dir = mkdtempSync(path.join(os.tmpdir(), "mm-models-"));
  storage = getMediaStorage({ NODE_ENV: "test", LOCAL_MEDIA_DIR: dir } as NodeJS.ProcessEnv, "models")!;
  id = (await t.sql<{ id: string }[]>`select id from public.products where slug = 'olive-oil'`)[0]!.id;
});
after(async () => {
  await t.close();
  rmSync(dir, { recursive: true, force: true });
});

test("an uploaded model reaches the catalog; a new one replaces it and removes the old file", async () => {
  await saveModel(t.sql, storage, admin, id, glb, 0.3);
  const first = await asset();
  assert.match(first.glbUrl!, new RegExp(`^/api/media/${id}/[0-9a-f-]{36}\\.glb$`));
  assert.equal(first.heightMeters, 0.3);
  assert.ok(first.triangles! > 100);

  await saveModel(t.sql, storage, admin, id, glb, 0.5);
  const second = await asset();
  assert.notEqual(second.glbUrl, first.glbUrl, "a new address, so no browser shows the old model");
  assert.equal(files().length, 1);
  await setModelHeight(t.sql, admin, id, 0.25);
  assert.equal((await asset()).heightMeters, 0.25);
});

test("refused uploads leave the current model and no stray file", async () => {
  const before = await asset();
  await assert.rejects(saveModel(t.sql, storage, admin, id, Buffer.from("not a model"), 0.3), ModelError);
  await assert.rejects(saveModel(t.sql, storage, admin, id, glb, 9), /between 1 cm and 3 m/);
  await assert.rejects(saveModel(t.sql, storage, admin, "00000000-0000-4000-8000-000000000000", glb, 0.3), /not found/);
  assert.deepEqual(await asset(), before);
  assert.equal(files().length, 1);
});

test("removing the model takes the file away and the product keeps selling with its photos", async () => {
  await deleteModel(t.sql, storage, admin, id);
  assert.equal((await asset()).glbUrl ?? null, null);
  assert.equal(files().length, 0);
  await assert.rejects(setModelHeight(t.sql, admin, id, 0.2), /no 3D model/);
});
