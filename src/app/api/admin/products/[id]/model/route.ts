import { clientIp, requireApi } from "@/lib/admin/guard";
import { saveModel } from "@/lib/admin/services/models";
import { json, refreshProductPages, sameOrigin } from "@/lib/admin/upload";
import { logError } from "@/lib/log";
import { MAX_MODEL_BYTES, ModelError } from "@/lib/media/glb";
import { getMediaStorage, mediaStatus } from "@/lib/media/storage";
import { storageFull } from "@/lib/usage/watch";

export const dynamic = "force-dynamic";

/** Upload (or replace) the 3D model of a product. multipart/form-data: file (.glb), heightM */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!sameOrigin(req)) return json(403, { error: "Cross-site request refused" });
  const auth = await requireApi("products.edit");
  if (auth instanceof Response) return auth;
  const storage = getMediaStorage(undefined, "models");
  if (!storage) return json(503, { error: mediaStatus().detail });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return json(404, { error: "Unknown product" });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_MODEL_BYTES + 64 * 1024) return json(413, { error: `File is larger than ${MAX_MODEL_BYTES / 1024 / 1024} MB` });
  const full = await storageFull(auth.sql);
  if (full) return json(507, { error: full });
  try {
    const fd = await req.formData();
    const file = fd.get("file");
    if (!(file instanceof File)) return json(400, { error: "No file" });
    const info = await saveModel(auth.sql, storage, { id: auth.session.user.id, email: auth.session.user.email, ip: await clientIp() }, id, Buffer.from(await file.arrayBuffer()), Number(fd.get("heightM")));
    const [p] = await auth.sql<{ slug: string }[]>`select slug from public.products where id = ${id}`;
    refreshProductPages(p?.slug);
    return json(200, { ...info });
  } catch (e) {
    if (e instanceof ModelError) return json(422, { error: e.message });
    logError("[model upload]", e);
    return json(500, { error: "Upload failed. Nothing was changed." });
  }
}
