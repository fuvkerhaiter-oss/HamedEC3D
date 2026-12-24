# Adding products (owner guide)

Two ways: one by one in **Admin → Products → New product**, or many at once with a **CSV import**.
Either way a product only goes live once it passes the **publish check**:

- at least one photo;
- a description of 40+ characters;
- a category;
- an active variant with a price in **EUR and USD**.

Sample/demo products can never be published in production.

## Pet categories (departments)

The store's departments are set in one place, `src/lib/catalog/pet-categories.ts`. Migration `20261208000001_pet_categories.sql` creates them, together with their 3D store sections:

| category_slug | Name |
|---|---|
| `dogs` | Dogs |
| `cats` | Cats |
| `toys` | Toys |
| `feeding` | Feeding |
| `beds-comfort` | Beds & Comfort |
| `grooming` | Grooming |
| `walking-travel` | Walking & Travel |
| `health-care` | Health & Care |

These names are what shoppers see in four places: the catalog filters, the breadcrumbs, the category pages (`/category/<slug>`) and the shelf signs and map of the 3D store.

To write a category's intro text (shown on its landing page and used as the search snippet), go to **Admin → Categories**. Nothing is written for you automatically.

### Moving your existing product out of "Household"

The old supermarket departments (Pantry, Drinks, Snacks, Household) are never deleted. The migration hides them only when they hold no real product. Your product filed under Household keeps that category visible until you move it:

1. Open **Admin → Products** and click the product.
2. In **Category**, pick the right pet category (for example *Dogs* or *Toys*) and save.
   For several products at once: tick them in the list and pick the category in the bar that appears at the top.
3. Open **Admin → Categories**, open **Household** and switch it off (inactive). It disappears from the catalog, the sitemap and the 3D signs. Nothing is deleted.

## CSV import (many products)

1. Open **Admin → Products** and, under "Import products from CSV", click **Download the empty template**.
2. Fill one row per **variant**. Rows with the same `product_slug` belong to the same product.

| Column | Required | Example | Notes |
|---|---|---|---|
| `product_slug` | yes* | `rope-tug-toy` | lowercase, a–z 0–9 and `-`. *Or give `product_name` and the slug is made from it |
| `product_name` | yes | `Rope Tug Toy` | |
| `category_slug` | for publishing | `toys` | one of the slugs above |
| `status` | no | `published` | `draft` (default), `published` or `archived`. `published` only takes effect if the publish check passes |
| `description` | for publishing | 40+ characters | plain text |
| `brand` | no | | |
| `tags` | no | `dog;tug;rope` | separated by `;` |
| `variant_sku` | yes | `RTT-M` | unique per variant |
| `variant_name` | no | `Medium` | defaults to "Default" |
| `price_eur` | for publishing | `12.90` | VAT-inclusive EU price, decimal point |
| `price_usd` | for publishing | `13.90` | US price before sales tax |
| `stock` | no | `25` | whole number, logged as a "CSV import" stock movement |
| `weight_grams` | recommended | `180` | used for weight-based shipping |
| `barcode` | no | | |

3. Upload the file with **Dry run** ticked (the default). Nothing is saved. You get:
   - a **row-by-row preview** ("Row 2: rope-tug-toy / RTT-M → create");
   - or **row-level errors** ("Row 5: Invalid EUR price "12,90""). If any row has an error, **nothing** is written: fix the file and try again.
4. Untick **Dry run** and import.
   - New products are created as **drafts**.
   - Rows with `status=published` that fail the publish check (usually: no photo yet) stay drafts. They are listed in the result.
5. **Photos:** open **Admin → Product photos** and drop the image files there. Name each file after the product slug or a SKU (`rope-tug-toy.jpg`, `rope-tug-toy-2.jpg`, `RTT-M.webp`) and they are matched automatically.
6. Publish the drafts from **Admin → Products** (tick them and use **Publish**). Any product that still fails the check tells you exactly what is missing.

Re-importing the same file updates the products by slug and SKU instead of creating duplicates.

## A real 3D model (optional, but it sells)

Open the product in **Admin → Products**, section **3D model**, and choose a `.glb` file of exactly this product. It is made web-ready in your browser, you see it turning, then you save it. From then on customers can turn the product around on its page, and it stands on the 3D shelf as itself instead of a photo box. Ask the supplier for the model, or have it made from the real product.

## Rules (please keep them)

- Only real products you can actually ship. No sample or placeholder listings.
- Never write reviews, ratings, "best seller" claims or delivery promises into descriptions. Delivery options and costs are shown at checkout from your shipping settings.
- Use your own photos or photos your supplier lets you use.
