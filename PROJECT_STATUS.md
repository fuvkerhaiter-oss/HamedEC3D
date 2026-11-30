# Project Status

Short, current state only. Full history (2026-11-20 → 29): `docs/history/PROJECT_STATUS_LOG_2026-11-20_to_11-29.md`.
Old audits/reports: `docs/history/`. Current audit: `AUDIT_PRODUCTION_2026-11-29.md`. Launch brief: `docs/LAUNCH_BRIEF_2026-11-30.md`.

## Current task
Launch fix-all on branch `launch/fix-all` (PR to `main`, not merged). Phases 1–12 of the launch brief, one commit per fix.
- **Phase 1 done:** 29 Nov local fixes committed as 7 commits (CI typecheck, multiplayer off by default, Xmas PNG → WebP, Italian VAT / dummy-number legal gate, "ordering opens soon" notice, a11y/e2e fixes, lint 0 warnings). CI also runs on `launch/**` pushes. GitHub CI "checks" job green on `23714cd`.
- **Phase 2 done:** loose root assets (PNG/WebP/MP3/FBX/MP4, `source/`, `christmas/`, `3D models/`, `textures/`) moved to git-ignored `assets-src/` (README inside, nothing deleted; Xmas PNG originals restored there). Old reports in `docs/history/`.
- **Phase 3 done:** legal gate also checks REA (required for Italy) and postcode + city; public legal pages replace VAT/REA/dummy numbers with "company details are being finalised" while the seller identity is invalid; `/about` + verified business details on `/contact`; `/admin/launch` (super admin) built on the same `checkoutGate()` as `/api/health`; Christmas music off in code unless its licence is confirmed (track moved to `licensing-hold/`). Checks: typecheck · lint 0/0 · unit 284/284 · integration 85/85 · db ok · e2e 29 passed (+ launch test fixed, admin/legal re-run 10/10).
- **Phase 4 done:** `lib/catalog/pet-categories.ts` (Dogs, Cats, Toys, Feeding, Beds & Comfort, Grooming, Walking & Travel, Health & Care) + migration `20261208000001_pet_categories.sql` (adds them + 3D sections; hides Pantry/Drinks/Snacks/Household only while they hold no real product; deletes nothing; unit test keeps them in sync). 3D signs, minimap, filters, breadcrumbs, sitemap read these DB categories. "Pet store" copy everywhere; hero CTA "Shop pet products". CSV import: template download + dry-run row preview; `docs/ADDING_PRODUCTS.md`. Checks: typecheck · lint 0/0 · unit 287 · integration 85 · db ok · e2e 30 passed (headline test fixed + re-run).
- Owner: move the live Household product to a pet category, then switch Household off (docs/ADDING_PRODUCTS.md). The homepage hero still (`src/assets/hero/store-first-view.webp`) shows the old "Pantry · Snacks · Drinks · Household" sign: re-capture it once pet products are on the shelves.
- **Phase 5 (code done, partly verified):** notify-me (table + RLS + rate limit + double opt-in + admin list/CSV + send-once launch email, integration 5/5, db ok), delivery time from shipping settings, photo zoom, empty cart → catalog. typecheck/lint/unit 288 OK. NOT yet run: full integration suite, e2e (notify.spec.ts new).
- **Phase 6 (started):** home no longer preloads the 3D store; tests/e2e/perf.spec.ts budgets (NOT yet run — may fail and need tuning); 22 MB intermediate GLBs moved to assets-src/intermediate.
- **Stopped here (usage limit).** Resume: run npm run test:integration + npm run test:e2e, fix, push, check CI; then Phases 6 (GLB compression, FPS) → 12 per docs/LAUNCH_BRIEF_2026-11-30.md. Interim audit: AUDIT_INTERIM_2026-11-30.md.
- Env note: failed e2e runs can leave an orphaned embedded postgres.exe (port 54340) → stop it before re-running.

## Completed (live on `main` @ d86a148, see history log for detail)
3D first-person store (desktop + touch), catalog with filters, server-side pricing, Stripe Checkout + webhook (test-mode tested), orders state machine, dropshipping engine (mock supplier labelled), admin (products, CSV import, shipping, legal pages, settings, rentals, visitors), legal gate, `/api/health`, rental shops, a11y (axe) e2e, SEO basics.

## Known bugs / limitations
- Production checkout closed: no real seller identity, no shipping zones (owner data).
- Live Terms show the dummy VAT IT12345678901 / REA 1234567 (gate now refuses them; Phase 3 hides them).
- Catalog: 1 product under "Household"; store aisles still supermarket-themed (Phase 4).
- Desktop home 18.7 MB live (PNG fix not deployed; Phase 6 budgets).
- Licences UNKNOWN for supermarket/trolley/Xmas models and store music (`ASSET_INVENTORY.md`).
- Analytics, alert webhook, uptime monitor, admin MFA: not confirmed in production.

## Next steps
Phases 3–12 of `docs/LAUNCH_BRIEF_2026-11-30.md`, then owner checklist in the final audit.
