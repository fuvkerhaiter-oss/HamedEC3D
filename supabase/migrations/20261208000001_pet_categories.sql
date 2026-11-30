-- Pet store departments (src/lib/catalog/pet-categories.ts is the single config; tests/unit/pet-categories.test.ts
-- checks this file matches it). Adds the categories and their 3D store sections. Nothing is deleted.
--
-- The supermarket departments from the first demo seed (pantry, drinks, snacks, household) are switched OFF
-- (is_active = false: hidden from the catalog, filters, sitemap and 3D signs) ONLY when they hold no real product.
-- A category that still holds a real product stays visible until the owner moves the product to a pet category
-- (Admin → Products → product → Category), then switches it off in Admin → Categories. See docs/ADDING_PRODUCTS.md.

insert into public.categories (slug, name, sort_order, is_active) values
  ('dogs', 'Dogs', 10, true),
  ('cats', 'Cats', 20, true),
  ('toys', 'Toys', 30, true),
  ('feeding', 'Feeding', 40, true),
  ('beds-comfort', 'Beds & Comfort', 50, true),
  ('grooming', 'Grooming', 60, true),
  ('walking-travel', 'Walking & Travel', 70, true),
  ('health-care', 'Health & Care', 80, true)
on conflict (slug) do nothing;

insert into public.store_sections (slug, name, category_id, sort_order)
select c.slug, c.name, c.id, c.sort_order
  from public.categories c
 where c.slug in ('dogs', 'cats', 'toys', 'feeding', 'beds-comfort', 'grooming', 'walking-travel', 'health-care')
on conflict (slug) do nothing;

update public.categories c
   set is_active = false
 where c.slug in ('pantry', 'drinks', 'snacks', 'household')
   and c.is_active
   and not exists (
     select 1 from public.products p
      where p.category_id = c.id and p.deleted_at is null and p.is_mock = false
   );
