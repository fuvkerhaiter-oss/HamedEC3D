-- Dropshipping tools for shop renters: products can be imported from their own store (Shopify address or a CSV file)
-- and carry private supplier details, so the renter sees their profit per product and where to order it.
-- supplier_cost is in integer minor units, in the product's own currency, shipping included. It is never public.
-- import_key: which product of the renter's store this is, so a second import updates it instead of adding a copy.
-- photo_source_url: a photo still to be copied from the renter's store (emptied once it is copied).
-- Additive only: five empty columns and one index. No existing data is modified.
--
-- Rollback (manual, if ever needed):
--   drop index if exists public.tenant_products_import_key;
--   alter table public.tenant_products drop column if exists supplier_url, drop column if exists supplier_cost,
--     drop column if exists supplier_note, drop column if exists import_key, drop column if exists photo_source_url;

alter table public.tenant_products
  add column supplier_url text check (supplier_url is null or (char_length(supplier_url) <= 600 and supplier_url ~ '^https?://')),
  add column supplier_cost int check (supplier_cost is null or supplier_cost between 0 and 100000000),
  add column supplier_note text check (supplier_note is null or char_length(supplier_note) <= 300),
  add column import_key text check (import_key is null or char_length(import_key) between 1 and 200),
  add column photo_source_url text check (photo_source_url is null or (char_length(photo_source_url) <= 1000 and photo_source_url ~ '^https://'));

create unique index tenant_products_import_key on public.tenant_products (tenant_id, import_key) where import_key is not null;
