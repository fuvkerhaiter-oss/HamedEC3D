"use client";
/** 3D model of a product: pick any GLB, it is made web-ready in this browser, look at it, save it. */
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { deleteModelAction, modelHeightAction } from "@/app/admin/(panel)/products/image-actions";
import { ActionForm } from "@/features/admin/ActionForm";
import { ModelViewer } from "@/features/model-viewer/ModelButton";
import type { PreparedModel } from "@/features/model-viewer/prepare-model";
import { kb, uploadWithProgress } from "./images/client-image";

type Model = { url: string; heightM: number; triangles: number | null; bytes: number | null };
const cm = (m: number) => String(Math.round(m * 1000) / 10);

export function ProductModel({ productId, name, model, canEdit }: { productId: string; name: string; model: Model | null; canEdit: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [ready, setReady] = useState<(PreparedModel & { url: string }) | null>(null);
  const [height, setHeight] = useState(model ? cm(model.heightM) : "");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  useEffect(() => () => { if (ready) URL.revokeObjectURL(ready.url); }, [ready]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    setBusy("Making it ready for phones… large files take a minute");
    try {
      const { prepareModel } = await import("@/features/model-viewer/prepare-model");
      const m = await prepareModel(file);
      setReady({ ...m, url: URL.createObjectURL(m.file) });
      // Many files aren't in metres. A plausible size is proposed, anything else is left to the owner.
      if (!model) setHeight(m.size.y >= 0.02 && m.size.y <= 2.5 ? cm(m.size.y) : "");
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(null);
    if (input.current) input.current.value = "";
  }
  async function save() {
    const h = Number(height.replace(",", ".")) / 100;
    if (!ready) return;
    if (!(h >= 0.01 && h <= 3)) return setError("Type the real height of the product in centimetres, for example 25");
    setError(null);
    setBusy("Saving…");
    const r = await uploadWithProgress(`/api/admin/products/${productId}/model`, { file: ready.file, heightM: String(h) }, "model.glb", (p) => setBusy(`Saving… ${p}%`));
    setBusy(null);
    if (!r.ok) return setError(r.body.error ?? "Upload failed. Nothing was changed.");
    setReady(null);
    router.refresh();
  }

  const url = ready?.url ?? (show ? model?.url : null);
  return (
    <div className="space-y-3 text-sm">
      <p className="text-ink-soft">With a real 3D model, customers can turn the product around on its page and in the 3D store, and it stands on the shelf as itself instead of a photo box. Use only a model of exactly this product that you may use (from the supplier, or made from the real thing).</p>
      {url && <div className="relative aspect-square max-w-sm overflow-hidden rounded-2xl bg-sand"><ModelViewer key={url} url={url} name={name} /></div>}
      {model && !ready && (
        <>
          <p>In the shop: {cm(model.heightM)} cm tall{model.triangles ? `, ${model.triangles.toLocaleString("en")} triangles` : ""}{model.bytes ? `, ${kb(model.bytes)}` : ""}. {!show && <button type="button" onClick={() => setShow(true)} className="font-medium underline">Look at it</button>}</p>
          {canEdit && (
            <div className="flex flex-wrap items-end gap-3">
              <ActionForm action={modelHeightAction} inline submitLabel="Save height" variant="ghost">
                <input type="hidden" name="productId" value={productId} />
                <label>Height in cm <input name="heightCm" inputMode="decimal" defaultValue={cm(model.heightM)} className="admin-input ml-1 w-24 font-mono" /></label>
              </ActionForm>
              <ActionForm action={deleteModelAction} inline submitLabel="Remove the 3D model" variant="danger" confirm="Remove the 3D model? The photos stay."><input type="hidden" name="productId" value={productId} /></ActionForm>
            </div>
          )}
        </>
      )}
      {ready && (
        <div className="space-y-3 rounded-xl bg-cream p-4">
          <p>Ready: {kb(ready.file.size)}, {ready.triangles.toLocaleString("en")} triangles{ready.triangles < ready.trianglesBefore ? ` (was ${ready.trianglesBefore.toLocaleString("en")})` : ""}. Turn it around and check that it looks right.</p>
          <label className="block">Real height in cm <input value={height} onChange={(e) => setHeight(e.target.value)} inputMode="decimal" placeholder="25" className="admin-input ml-1 w-24 font-mono" /></label>
          <div className="flex gap-2"><button type="button" className="btn-primary" disabled={!!busy} onClick={save}>Save to the shop</button><button type="button" className="btn-ghost" disabled={!!busy} onClick={() => setReady(null)}>Cancel</button></div>
        </div>
      )}
      {canEdit && !ready && (
        <>
          <input ref={input} type="file" accept=".glb,model/gltf-binary" className="sr-only" id={`model-${productId}`} aria-label="3D model file" onChange={(e) => pick(e.target.files?.[0])} />
          <button type="button" className="btn-primary" disabled={!!busy} onClick={() => input.current?.click()}>{model ? "Replace the 3D model" : "Add a 3D model (.glb)"}</button>
        </>
      )}
      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
    </div>
  );
}
