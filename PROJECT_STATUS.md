# Project Status

Short, current state only. Full history (2026-11-20 → 29): `docs/history/PROJECT_STATUS_LOG_2026-11-20_to_11-29.md`.
Old audits/reports: `docs/history/`. Last full audit: `AUDIT_PRODUCTION_2026-11-29.md`. Launch brief: `docs/LAUNCH_BRIEF_2026-11-30.md`.

## Completed
Live on `main` @ d86a148: 3D store, catalog, server-side pricing, Stripe Checkout + webhook (test mode), orders, dropshipping engine (mock supplier labelled), admin, legal gate, `/api/health`, rental shops.

On `launch/fix-all`, last commit 2aaf373: French seller texts, 7-day shop trials (migration `20261218000001`).

On `launch/fix-all`, in the open PR (2026-12-24):
- **Mall**: entrance hall with the balloon dog and cat, four wall shelves (W1–W4), Golden and Garden Avenue with 40 shops, three courts. Plans are data (`env/hall.ts`, `env/mall.ts`), all geometry is ours. The old supermarket building is retired (`assets-src/retired/`).
- **Map**: whole mall, search, pin, "Show me the way" with arrows on the floor; links `/store?shop=…`, `?at=…`, `?map=1`.
- **Landing page**: film of the mall that follows the scroll (`features/home/film`), brand hook on a real 3D shop, practice wheel.
- **Loading screen**: the mall's front doors open with the real progress. Start-up rebuilt (`Backstage.tsx`): see "3D" in `ARCHITECTURE.md` before adding lights or late parts.
- **Rewards club** (points, levels, vouchers, giveaways; migration `20261223000001`), **3D product models** (Admin → product → 3D model), rent-a-shop pages.
- **Audit fixes**: France instead of Italy as home country, English legal templates for a French seller, one main landmark per page, keyboard-scrollable tables and shop plan, `/admin/launch` names missing database updates.
- Checks on 2026-12-24: typecheck and lint clean, production build, unit 321, integration 120, e2e 37 passed / 2 skipped (`/pages/terms` is not in the test data; checked by hand with axe, 0 violations).
- `npm run test:e2e` says "Postgres init script failed" when an interrupted run still holds port 54340: use `E2E_DB_PORT=54344`.

## Current task
PR open: https://github.com/fuvkerhaiter-oss/HamedEC3D/pull/1 (all GitHub checks passed on d91cd9b). Waiting for the owner's yes to update the live database and merge.

## Known bugs
- Live site (checked 2026-12-24): checkout closed; Terms and Legal notice still show the invented VAT number IT12345678901. This version hides it; the real data has to be entered (Next steps 2).
- First visit to the 3D store takes about 8–9 s on a fast computer (second visit about 4 s): the browser builds about 100 material programs. Real phones not measured, only emulated ones.
- Product photos stand on boxes until real `.glb` models are uploaded.
- Licences UNKNOWN: trolley, Christmas models, store music (`ASSET_INVENTORY.md`).
- Safari and Firefox were not tested; the hero film has a `<video>` fallback for browsers without WebCodecs.

## Next steps
Before going live, in this order (owner decisions marked ★):
1. ★ French Stripe account (the current one is Italian and can't be moved): live keys, webhook `/api/webhooks/stripe` with all events listed in `INTEGRATION_GUIDE.md`, one test order, then `STRIPE_ALLOW_LIVE=true`.
2. ★ Seller data in Admin → Settings (SIRET, VAT number or 293 B exemption, email, phone, mediator), Kbis must cover online retail and renting out shop space; a lawyer reviews the texts, then publish them.
3. ★ Shipping zones and prices; real products with photos.
4. Update the live database **before** merging: paste `docs/live-database-update.sql` into the Supabase SQL editor and run it. It copies the tables it touches, adds all four missing updates (20261208, 20261209, 20261218, 20261223), can be run twice, and lists bookings on shop-1…4 (they moved and are 10 × 16 m now, were 18 × 24 m).
5. Merge the PR (this puts it online), then check that `/admin/launch` shows the row "Database" green.
6. ★ Licence proofs, or switch the assets off (`NEXT_PUBLIC_CHRISTMAS=off`; music and trolley need a replacement).
7. ★ Giveaways: only France is preselected; other countries have their own formalities.
8. Analytics domain, alert webhook, uptime monitor, admin two-factor, Supabase server key (needed to delete accounts completely).
