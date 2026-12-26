/** Saves imported products on a renter's shelves and copies their photos into our own storage, one photo per call. */
import { inTx, type Db } from "../../db/client";
import { ImageValidationError, processProductImage, TENANT_PHOTO } from "../../media/process";
import type { MediaStorage } from "../../media/storage";
import { listOptions, saveOptions } from "../checkout/setup";
import type { ImportInput } from "../schema";
import { getOwnProduct, MAX_PRODUCTS, mediaUrl, newImageKey, setProductImage, TenantError } from "../service";
import { type Download, DownloadError } from "./remote";

export interface ImportOutcome {
  created: number;
  updated: number;
  /** New products left out because the shelves are full. */
  noRoom: number;
}

/**
 * Products already imported (same key) get the new name, text, price and Buy link. Their photo, shelf place, supplier
 * details and whether they are published stay as the renter left them. The others are added while there is room.
 */
export async function importProducts(db: Db, tenantId: string, input: ImportInput, withOptions = false): Promise<ImportOutcome> {
  return inTx(db, async (tx) => {
    await tx`select id from public.tenant_accounts where id = ${tenantId} for update`; // serialise the count check
    const have = await tx<{ id: string; import_key: string | null; sort: number }[]>`select id, import_key, sort from public.tenant_products where tenant_id = ${tenantId}`;
    const known = new Map(have.filter((p) => p.import_key).map((p) => [p.import_key!, p.id]));
    let count = have.length;
    let sort = Math.max(0, ...have.map((p) => p.sort));
    const out: ImportOutcome = { created: 0, updated: 0, noRoom: 0 };
    /** Sizes from the store; the cost the renter typed in for a size stays when the store doesn't tell one. */
    const sizes = async (id: string, options: ImportInput["items"][number]["options"]) => {
      if (!withOptions || !options?.length) return;
      const known = new Map((await listOptions(tx, [id])).map((o) => [o.label, o.supplier_cost]));
      await saveOptions(tx, tenantId, id, options.map((o) => ({ ...o, cost: o.cost ?? known.get(o.label) ?? null })));
    };
    for (const i of input.items) {
      const id = known.get(i.key);
      if (id) {
        await tx`
          update public.tenant_products set title = ${i.title}, description = ${i.description}, price = ${i.price}, currency = ${input.currency},
                 payment_url = coalesce(${i.link}, payment_url), supplier_url = coalesce(${i.supplierUrl}, supplier_url),
                 supplier_cost = case when currency = ${input.currency} then coalesce(${i.cost}::int, supplier_cost) else ${i.cost}::int end,
                 photo_source_url = case when image_path is null then ${i.image} else null end, updated_at = now()
           where id = ${id} and tenant_id = ${tenantId}`;
        await sizes(id, i.options);
        out.updated++;
      } else if (count >= MAX_PRODUCTS) {
        out.noRoom++;
      } else {
        const [row] = await tx<{ id: string }[]>`
          insert into public.tenant_products (tenant_id, title, description, price, currency, payment_url, status, sort, supplier_url, supplier_cost, import_key, photo_source_url)
          values (${tenantId}, ${i.title}, ${i.description}, ${i.price}, ${input.currency}, ${i.link}, ${input.publish ? "published" : "draft"}, ${++sort},
                  ${i.supplierUrl}, ${i.cost}, ${i.key}, ${i.image})
          returning id`;
        known.set(i.key, row!.id);
        await sizes(row!.id, i.options);
        count++;
        out.created++;
      }
    }
    return out;
  });
}

/** Big enough for the shelves; Shopify's file servers then send a smaller file. */
function smaller(url: string): string {
  const u = new URL(url);
  if (u.hostname === "cdn.shopify.com" || u.pathname.startsWith("/cdn/shop/")) u.searchParams.set("width", String(TENANT_PHOTO.maxEdge));
  return u.href;
}

export type PhotoOutcome = { ok: true; url: string | null } | { ok: false; error: string; retry: boolean };

/**
 * Copies the waiting photo of one product. A photo that can never work (gone, not a picture) is forgotten so it isn't
 * tried again; after a connection problem it stays waiting.
 */
export async function copyPhoto(db: Db, storage: MediaStorage, tenantId: string, productId: string, download: Download): Promise<PhotoOutcome> {
  const p = await getOwnProduct(db, tenantId, productId);
  if (!p) throw new TenantError("That product no longer exists.");
  const forget = () => db`update public.tenant_products set photo_source_url = null where id = ${productId} and tenant_id = ${tenantId}`;
  const source = p.photo_source_url;
  if (!source || p.image_path) {
    if (source) await forget();
    return { ok: true, url: mediaUrl(p.image_bucket, p.image_path) };
  }
  try {
    const file = await download(smaller(source), { maxBytes: 10 * 1024 * 1024, timeoutMs: 15_000 });
    if (file.status !== 200) {
      const retry = file.status === 429 || file.status >= 500;
      if (!retry) await forget();
      return { ok: false, error: "The photo isn't available in your store.", retry };
    }
    const img = await processProductImage(file.body, TENANT_PHOTO);
    const key = newImageKey(tenantId);
    await storage.put(key, img.data, img.mimeType);
    // Only while it is still waiting: the renter may have uploaded their own photo meanwhile.
    const taken = await db`update public.tenant_products set photo_source_url = null where id = ${productId} and tenant_id = ${tenantId} and image_path is null and photo_source_url = ${source} returning id`;
    if (!taken.length) {
      await storage.remove([key]).catch(() => {});
      return { ok: true, url: null };
    }
    await setProductImage(db, tenantId, productId, storage.bucket, key);
    return { ok: true, url: mediaUrl(storage.bucket, key) };
  } catch (e) {
    if (e instanceof ImageValidationError) {
      await forget();
      return { ok: false, error: e.message, retry: false };
    }
    if (e instanceof DownloadError) return { ok: false, error: e.message, retry: true };
    throw e;
  }
}
