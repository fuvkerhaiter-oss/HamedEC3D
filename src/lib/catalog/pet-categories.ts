/**
 * The store's departments: ONE config for the pet store. The migration supabase/migrations/20261208000001_pet_categories.sql
 * creates exactly these categories + 3D store sections (tests/unit/pet-categories.test.ts keeps them in sync), and
 * everything else reads the categories from the database: catalog filters, breadcrumbs, sitemap, category landing
 * pages, the 3D aisle signs and the minimap (they show the names of the categories stocked on each aisle).
 *
 * `metaDescription` is the default search snippet for the category landing page (factual, no claims). The intro text
 * shown on the page is the category description the owner writes in Admin → Categories (nothing auto-published).
 */
export interface PetCategory {
  slug: string;
  name: string;
  sortOrder: number;
  metaDescription: string;
}

export const PET_CATEGORIES: readonly PetCategory[] = [
  { slug: "dogs", name: "Dogs", sortOrder: 10, metaDescription: "Products for dogs at WEGO SHIIIP: shop the range with prices in EUR (EU) and USD (US)." },
  { slug: "cats", name: "Cats", sortOrder: 20, metaDescription: "Products for cats at WEGO SHIIIP: shop the range with prices in EUR (EU) and USD (US)." },
  { slug: "toys", name: "Toys", sortOrder: 30, metaDescription: "Pet toys at WEGO SHIIIP: toys for dogs and cats, with prices in EUR (EU) and USD (US)." },
  { slug: "feeding", name: "Feeding", sortOrder: 40, metaDescription: "Pet feeding at WEGO SHIIIP: bowls, feeders and feeding accessories, with prices in EUR and USD." },
  { slug: "beds-comfort", name: "Beds & Comfort", sortOrder: 50, metaDescription: "Pet beds and comfort at WEGO SHIIIP: beds, blankets and resting spots, with prices in EUR and USD." },
  { slug: "grooming", name: "Grooming", sortOrder: 60, metaDescription: "Pet grooming at WEGO SHIIIP: brushes and grooming accessories, with prices in EUR and USD." },
  { slug: "walking-travel", name: "Walking & Travel", sortOrder: 70, metaDescription: "Walking and travel for pets at WEGO SHIIIP: leads, harnesses and carriers, with prices in EUR and USD." },
  { slug: "health-care", name: "Health & Care", sortOrder: 80, metaDescription: "Pet health and care at WEGO SHIIIP: everyday care accessories, with prices in EUR and USD." },
];

/** Supermarket departments from the first demo seed; the migration hides them only while they hold no real product. */
export const LEGACY_SUPERMARKET_SLUGS = ["pantry", "drinks", "snacks", "household"] as const;

export function petCategory(slug: string): PetCategory | undefined {
  return PET_CATEGORIES.find((c) => c.slug === slug);
}
