import { ArrowUpRight } from "lucide-react";
import Link from "@/components/SmartLink";
import { Badge, Card, Notice, PageHeader } from "@/features/admin/ui";
import { buildStoreLayout } from "@/features/store3d/layout";
import { STORE_ENV, shelfPlace } from "@/features/store3d/env/hall";
import { requirePage } from "@/lib/admin/guard";
import { loadCatalogSql } from "@/lib/catalog/sql-source";
import { getSql } from "@/lib/db/client";

export const metadata = { title: "Store (3D shelves)" };

/** Live preview of the shelf plan the 3D store builds from the published catalog + admin placements. */
export default async function StoreAdminPage() {
  await requirePage("store.manage");
  const { categories, products } = await loadCatalogSql(getSql(), "");
  const layout = buildStoreLayout(categories, products, STORE_ENV, "all");
  const byId = new Map(products.map((p) => [p.id, p]));
  const hidden = products.filter((p) => p.shelf?.hiddenInStore);
  return (
    <>
      <PageHeader
        title="3D store shelves"
        description="A map of the 3D store: which product is on which shelf. To move or hide a product, open it and use the “3D shelf” section."
        actions={<Link className="btn-primary" href="/store" target="_blank">Open 3D store<ArrowUpRight aria-hidden className="ml-1 inline h-4 w-4 align-[-3px]" /></Link>}
      />
      <div className="mb-4"><Notice>Your own products stand in four lit wall shelves around the golden dog in the entrance hall: W1 and W2 on the left as you walk in, W3 and W4 on the right. The 3D store shows a change within a minute.</Notice></div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {STORE_ENV.faces.map((f) => {
          const tags = layout.priceTags.filter((t) => t.faceId === f.id);
          const ids = [...new Set(tags.map((t) => t.productId))];
          const stocked = layout.stockedFaces.includes(f.id);
          return (
            <Card key={f.id} title={<span className="flex items-center gap-2"><span className="font-mono">{f.id}</span>{stocked ? <Badge tone="green">stocked</Badge> : <Badge>empty</Badge>}</span>}>
              <p className="text-xs text-ink-soft">{shelfPlace(f.id)} · {f.boards.length} shelves × {f.bays.length} bays · {ids.length} product(s)</p>
              {ids.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm">
                  {ids.map((id) => {
                    const p = byId.get(id)!;
                    return <li key={id} className="flex items-center gap-2"><Link className="truncate hover:underline" href={`/admin/products/${id}`}>{p.name}</Link>{p.shelf?.faceId === f.id && <Badge tone="amber">pinned</Badge>}{p.variants.every((v) => v.stockQuantity <= 0) && <Badge tone="red">sold out</Badge>}</li>;
                  })}
                </ul>
              )}
            </Card>
          );
        })}
      </div>
      {(layout.unplaced.length > 0 || hidden.length > 0) && (
        <Card title="Not on a shelf" className="mt-6">
          {layout.unplaced.length > 0 && <p className="text-sm">No shelf space: {layout.unplaced.map((id) => <Link key={id} className="mr-2 text-brand underline" href={`/admin/products/${id}`}>{byId.get(id)?.name}</Link>)}</p>}
          {hidden.length > 0 && <p className="mt-2 text-sm">Hidden by admin: {hidden.map((p) => <Link key={p.id} className="mr-2 text-brand underline" href={`/admin/products/${p.id}`}>{p.name}</Link>)}</p>}
          <p className="mt-2 text-xs text-ink-soft">These products are still sold in the catalog.</p>
        </Card>
      )}
    </>
  );
}
