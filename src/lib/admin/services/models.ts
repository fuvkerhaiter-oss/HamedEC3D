/** The 3D model of a product (one per product): same safety rules as photos (services/images.ts). */
import { randomUUID } from "node:crypto";
import { LOCAL_MODEL_PREFIX } from "../../catalog/source-map";
import { inTx, type Db } from "../../db/client";
import { MODEL_KEY, type MediaStorage } from "../../media/storage";
import { inspectGlb, ModelError } from "../../media/glb";
import { logActivity, type Actor } from "../audit";

const pathOf = (s: MediaStorage, key: string) => (s.driver === "local" ? LOCAL_MODEL_PREFIX + key : key);

/** Best effort: a file left behind costs a little storage, never a broken product. */
async function removeObjects(storage: MediaStorage, paths: string[]) {
  const keys = paths.map((p) => (storage.driver === "local" ? p.replace(LOCAL_MODEL_PREFIX, "") : p)).filter((k) => MODEL_KEY.test(k));
  await storage.remove(keys).catch((e) => console.error("[models] could not delete storage object", e));
}

export async function saveModel(db: Db, storage: MediaStorage, actor: Actor, productId: string, data: Buffer, heightM: number) {
  if (!(heightM >= 0.01 && heightM <= 3)) throw new ModelError("The height must be between 1 cm and 3 m");
  const info = inspectGlb(data);
  const key = `${productId}/${randomUUID()}.glb`;
  await storage.put(key, data, "model/gltf-binary");
  let old: { storage_path: string }[];
  try {
    old = await inTx(db, async (tx) => {
      const [p] = await tx<{ name: string }[]>`select name from public.products where id = ${productId} and deleted_at is null for update`;
      if (!p) throw new ModelError("Product not found");
      const before = await tx<{ storage_path: string }[]>`delete from public.product_3d_assets where product_id = ${productId} returning storage_path`;
      await tx`insert into public.product_3d_assets (product_id, storage_path, height_m, triangle_count, file_bytes, is_primary)
               values (${productId}, ${pathOf(storage, key)}, ${heightM.toFixed(3)}, ${info.triangles}, ${info.bytes}, true)`;
      await tx`update public.products set updated_at = now() where id = ${productId}`;
      await logActivity(tx, actor, { action: "product.model.upload", entity: "product", entityId: productId, summary: `Uploaded the 3D model of ${p.name} (${info.triangles.toLocaleString("en")} triangles, ${Math.round(info.bytes / 1024)} KB)`, after: { key, heightM } });
      return before;
    });
  } catch (e) {
    await removeObjects(storage, [pathOf(storage, key)]);
    throw e;
  }
  await removeObjects(storage, old.map((o) => o.storage_path));
  return info;
}

export async function setModelHeight(db: Db, actor: Actor, productId: string, heightM: number) {
  if (!(heightM >= 0.01 && heightM <= 3)) throw new ModelError("The height must be between 1 cm and 3 m");
  const rows = await db`update public.product_3d_assets set height_m = ${heightM.toFixed(3)} where product_id = ${productId} and is_primary returning id`;
  if (!rows.length) throw new ModelError("This product has no 3D model");
  await db`update public.products set updated_at = now() where id = ${productId}`;
  await logActivity(db, actor, { action: "product.model.height", entity: "product", entityId: productId, summary: `3D model height set to ${heightM} m` });
}

export async function deleteModel(db: Db, storage: MediaStorage | null, actor: Actor, productId: string) {
  const old = await db<{ storage_path: string }[]>`delete from public.product_3d_assets where product_id = ${productId} returning storage_path`;
  if (!old.length) return;
  await db`update public.products set updated_at = now() where id = ${productId}`;
  await logActivity(db, actor, { action: "product.model.delete", entity: "product", entityId: productId, summary: "Removed the 3D model", before: old });
  if (storage) await removeObjects(storage, old.map((o) => o.storage_path));
}
