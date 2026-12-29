# Project Status

Short, current state only. Full history (2026-11-20 → 29): `docs/history/PROJECT_STATUS_LOG_2026-11-20_to_11-29.md`.
Old audits/reports: `docs/history/`. Last full audit: `AUDIT_PRODUCTION_2026-11-29.md`. Launch brief: `docs/LAUNCH_BRIEF_2026-11-30.md`.

## Completed
Live on `main` @ d86a148: 3D store, catalog, server-side pricing, Stripe Checkout + webhook (test mode), orders, dropshipping engine (mock supplier labelled), admin, legal gate, `/api/health`, rental shops.

Live since 2026-12-24 (PR #1, merge commit 086b829; the live database has all updates):
- French seller texts, 7-day shop trials (migration `20261218000001`).
- **Mall**: entrance hall with the balloon dog and cat, four wall shelves (W1–W4), Golden and Garden Avenue with 40 shops, three courts. Plans are data (`env/hall.ts`, `env/mall.ts`), all geometry is ours. The old supermarket building is retired (`assets-src/retired/`).
- **Map**: whole mall, search, pin, "Show me the way" with arrows on the floor; links `/store?shop=…`, `?at=…`, `?map=1`.
- **Landing page**: film of the mall that follows the scroll (`features/home/film`), brand hook on a real 3D shop, practice wheel.
- **Loading screen**: the mall's front doors open with the real progress. Start-up rebuilt (`Backstage.tsx`): see "3D" in `ARCHITECTURE.md` before adding lights or late parts.
- **Rewards club** (points, levels, vouchers, giveaways; migration `20261223000001`), **3D product models** (Admin → product → 3D model), rent-a-shop pages.
- **Audit fixes**: France instead of Italy as home country, English legal templates for a French seller, one main landmark per page, keyboard-scrollable tables and shop plan, `/admin/launch` names missing database updates.
- Checks on 2026-12-24: typecheck and lint clean, production build, unit 321, integration 120, e2e 37 passed / 2 skipped (`/pages/terms` is not in the test data; checked by hand with axe, 0 violations).
- `npm run test:e2e` says "Postgres init script failed" when an interrupted run still holds port 54340: use `E2E_DB_PORT=54344`.

Live since 2026-12-24 (PR #2, merge commit 7bf1ee4): stay inside the free plans of Supabase and Vercel. Rules: "Staying inside the hosting plans" in `ARCHITECTURE.md`.
- Photos and 3D models come from our own `/media/…` address, resized once and then cached; Supabase is only read the first time.
- No pages loaded in advance (was 11–20 per page view on home, catalog and rent-a-shop; files per first visit 46 → 27, 55 → 26, 45 → 25), pages kept for up to an hour and rebuilt on changes, proxy skipped for anonymous visitors, film in parts, files kept a year by browsers.
- Only `main` deploys, and only when the website itself changed. CI runs once per push instead of twice.
- Smaller uploads, weekly cleanup of unused files (it now knows the shops' TV slides; the old button would have deleted them), nightly cleanup of helper rows.
- Admin → Limits & savings: bars, warnings, saving mode.
- Not smaller: the film (a newer format was tried and came out larger; the original frames of this version are gone) and the first 3D store visit (7.6 MB, of which about 3 MB is the Christmas decoration until 7 January).
- Checks: typecheck and lint clean, production build, unit 333, integration 128, e2e 41 passed / 2 skipped (`/pages/terms` is not in the test data).
- Checked on the live site: photos come from `/media` and are kept by the CDN, no file is read from Supabase by the browser, film plays on desktop and phone, 0 console errors on home, catalog, product and 3D store. Still to do: compare the usage pages of Supabase and Vercel after a day; open Admin → Limits & savings once signed in.

## Current task
**One question, two landing pages** (2026-12-29):
- `/` asks "Are you here to shop or to sell?" (`features/home/TwoDoors`, `.doors` in `globals.css`). Sign, divider beam, medallion and people are renders of our own 3D scene (`src/assets/home/doors`, `/cut`); people are tied to `--cut`, so they stay on their side.
- `/shop` is the shoppers' page (no renting on it), `/sell` the brands' page (own sign in 3D, pick a shop from above, steps, tools, prices, questions). `/rent-a-shop` is only the booking now.
- The menu follows the side (`components/SiteHeader`, `features/home/side.ts`). The admin's "homepage" words now belong to `/shop`.
- Anything that changes products, points or shops calls `revalidateLanding()` (`lib/cache/landing.ts`).
- Checks: typecheck clean, lint clean (src, tests, tools), production build, unit 409 of 410 (`voice/worklet.v1.js` only differs in Windows line endings on this computer), integration 181, e2e all passed / 2 skipped after two fixes.
- Running lint over everything also reads `.claude/worktrees/`; use `npx eslint src tests tools` on this computer.

**Commission on sales in rented shops, and renters' withdrawals** (released 2026-12-26; earns nothing until the rates are set and checkout in rented shops is switched on):
- Admin → Commission: rates with a live example, waiting time, smallest withdrawal, instant withdrawals, "every sale through the checkout", earnings by shop and period, CSV for the accountant. An increase starts 15 days later and renters get an email (EU Regulation 2019/1150).
- Renter: Balance page (ready, waiting, on its way, withdrawn), withdrawal to bank account or debit card, statement (CSV); rates shown before turning checkout on and on every order.
- The set-up of renters' Stripe accounts changed (Express dashboard, manual payouts): the platform pays Stripe's fees and covers negative balances. No renter account existed before, so nothing has to be moved.
- Texts that promised "we take nothing from your sales" are gone.
- Sales through a renter's own link or store can't carry a commission; the option "every sale must go through the checkout" closes those links.
- Migration `20261227000002_tenant_commission.sql` was run on the live database "Mega" on 2026-12-26, before the deploy.
- Not tested with the real Stripe Connect yet, only with the simulator and faked answers. Accountant: commission needs invoices and usually VAT.

**Rooms are back** (2026-12-27): 20 people a room, microphone, mute one or everyone, on computer and phone. They were switched off on the live site because the old version connected people directly and showed internet addresses; now everything goes through our own free relay (Worker `wego-rooms` in the shop's Cloudflare account, the owner agreed). Tested with 24 test visitors on the real relay, voice about 0.07 s; free for about 7 hours a day of one full, talking room. Design: "Rooms" in `ARCHITECTURE.md`.
- ★ Owner: load the privacy texts again in Admin → Pages (EN and FR: rooms, voice, searching the internet) and have them reviewed.
- Not tested with 20 real people on 20 real devices yet.
- Checks on 2026-12-27: typecheck and lint clean, unit 409, integration 181, e2e 48 passed / 2 skipped; exam: all new situations right with the test model and with the live free model.

**Goldie knows more** (2026-12-27; migration `20261229000001_ai_agent_owner.sql` was run on the live database "Mega" the same day): a chat for the owner in the admin area (real numbers as graphs, which products suit the customers), searching the internet with sources, graphs for renters and shoppers. The dog is always at the shopper's side; phones have an "Ask Goldie" button.

**AI assistant "Goldie"** (live since 2026-12-26; design: "AI assistant" in `ARCHITECTURE.md`). For shoppers and shop renters, with an admin page (switches, daily limit, test button, unanswered questions to teach, chats). Free and without a key: Google Gemma 4 on the shop's own Cloudflare account through the Worker `goldie-brain` (10,000 neurons a day, about 130 to 170 answers; then Goldie hides until midnight UTC). With a payment card on file at Vercel, NVIDIA Nemotron answers first.
- Exam with the real free model (`BRAIN=free npm run agent:exam`, needs a temporary TEST_TOKEN on the Worker): 26 of 27, the miss was fixed and that situation then right 3 of 3 times.
- Goldie also lives in the 3D store as a golden dog who walks people to products, shops and places and tells price, sizes and stock there (speech bubble at his head). Checked on a computer and in phone views; no measurable cost in speed.
- ★ Owner: load the privacy texts again in Admin → Pages (paragraph about the assistant, EN and FR) and have them reviewed.
★ Nightly job: `CRON_SECRET` is not among the project's settings in Vercel, so `/api/cron/maintenance` answers 401 and never runs (old chats, unpaid orders, reminders).
★ Vercel's terms allow the Hobby plan only for personal, non-commercial use: the shop needs the Pro plan.

**Dropshipping for shop renters**: live since 2026-12-26 (merge commit 061ca8a; both database updates were run on the live database "Mega" the same day, before the deploy). Live site checked on a computer and in a phone view, 0 errors. The checkout in rented shops is online but **switched off** (needs `STRIPE_CONNECT_WEBHOOK_SECRET` and the points below):
- **Import** (`/seller/products/import`): products, photos and sizes from the renter's Shopify store (official Storefront API without a key, read by the renter's browser) or a CSV file. A second import refreshes instead of adding copies. Photos are copied one by one while the products page is open; `import/remote.ts` refuses private network addresses.
- **Supplier and profit**: private supplier link, cost and note per product; profit per sale.
- **Checkout in rented shops** (see "Renters' checkout" in `ARCHITECTURE.md`): renters connect their own Stripe account, enter seller and delivery details; shoppers buy at `/buy/[id]`; orders with address, supplier link, tracking, refunds and CSV at `/seller/orders`; 4 emails. **Off** until switched on in Admin → Shop rentals → Tenants.
- **Company logos** (`components/Brand.tsx`, `lib/brands.ts`): Stripe, PayPal, Shopify, AliExpress and 16 more next to their names. DSers and Excel have no free official file, so they are only named.
- Rent-a-shop page, booking and trial emails explain the dashboard, import and dropshipping.
- Tested with: payment simulator, faked Stripe answers, Shopify's official test store (mock.shop). **Not tested**: the real Stripe Connect, a renter's real Shopify store.
- Checks on 2026-12-26: typecheck and lint clean, production build, unit 377, integration 145, e2e 41 passed / 2 skipped (`/pages/terms` is not in the test data).
- **Before the checkout is switched on with real money** ★: live Stripe account with Connect (`INTEGRATION_GUIDE.md`, "Checkout in rented shops"), one real test order, and a lawyer's answer on the marketplace duties (seller checks, information for shoppers, reports, DAC7 income reporting); the terms and privacy texts need a paragraph about it.
- Later: placing AliExpress orders automatically for renters (needs AliExpress's approval of our app).

Before that:
Wardrobe, pro dances and champions' stage: live since 2026-12-24 (PR #3, merge commit 7e3cf0b). Checked on the live site on a computer and in a phone view: 0 errors. Follow-up live since 2026-12-25 (PR #4, merge commit 8e6f34b, no database change), live site checked on a computer and in a phone view, 0 errors:
- Dancer, other shoppers and bots stand on the visible floor (they were 8.8 cm too low).
- Owner's wish: best shoppers' stage built into the left wall where the till was, the shopper's own character opposite on the right wall, till moved beside the doors, middle of the hall free; visitors start 2.3 m further back and see both.
- Clearer picture: sharpness adapts both ways (before, one stutter left it blurred for the whole visit, down to a third of a phone's sharpness), a narrower natural view, smaller round map, key help on a dark label that leaves after a while, dance button out of the way.
- Shelves: price tags in front of the shelf edge and more than twice as big (they were half hidden behind it), products without a photo show their name.
- Fitting room opens before the avenues are built and the hall rests from the tap on: on a slow device both at once kept the first visitor waiting over 15 s (found by GitHub's browser tests).
- Short messages stay long enough to be read, also when a slow device stands still for a moment (`hud/message-time.ts`).
- Dance button: "stop" pressed just as the dance ends no longer opens the row of dances (on phones it lies over the cart button), and a tap beside the row closes it. GitHub shows the errors of failed browser tests as notes on the check.
- Dancing right at the doors: the dancer steps forward so the camera has room and shows them from head to feet (`avatar/dance-spot.ts`; branch `fix/dance-view`).
- 12 outfits, 9 hats, 6 things for the back, 12 dances: simple ones free, the rest by level or points earned (royal costume with crown at 1,000 points, golden set for level 5).
- Fitting room (F, pause menu, magic mirror in the hall, `/store?wardrobe=1`), dances with G or number keys, seen from outside.
- Champions' stage at the entrance: the three best members as characters, places 4–10 on the board; only with consent. Admin → Rewards club can take a name off.
- Migration `20261225000001_club_wardrobe.sql` was run on the live database (Supabase project "Mega") on 2026-12-24, before the new version went online.
- The privacy texts (EN and FR templates) have a new paragraph about the stage: load them again in Admin → Pages before publishing.
- Checks on 2026-12-25: typecheck and lint clean, production build, unit 354, integration 130, e2e 41 passed / 2 skipped. The phone test also passes on two processor cores without a graphics card.
- Checks on 2026-12-24: typecheck and lint clean, production build, unit 345, integration 130, e2e 41 passed / 2 skipped (`/pages/terms` is not in the test data). Drawing speed in the hall is the same as the live version (measured with and without a slowed processor).

## Known bugs
- Live site (checked 2026-12-24): checkout closed until the seller data is entered (Next steps 2).
- Usage numbers for Vercel in the admin are estimates from our visitor log; Supabase downloads can't be measured from inside the app.
- First visit to the 3D store takes about 8–9 s on a fast computer (second visit about 4 s): the browser builds about 100 material programs. Real phones not measured, only emulated ones.
- "VAT included" is fixed text on product pages, cart, 3D store, homepage and guides: wrong if the seller turns out to be VAT exempt (art. 293 B). Make it follow Settings before selling.
- Product photos stand on boxes until real `.glb` models are uploaded.
- Licences UNKNOWN: trolley, Christmas models, store music (`ASSET_INVENTORY.md`).
- Safari and Firefox were not tested; the hero film has a `<video>` fallback for browsers without WebCodecs.

## Next steps
Before going live, in this order (owner decisions marked ★):
1. ★ Stripe account of the French seller ("Musicarium", it replaces the old Italian one; its business description and website must also name WEGO SHIIIP): live keys, webhook `/api/webhooks/stripe` with all events listed in `INTEGRATION_GUIDE.md`, one test order, then `STRIPE_ALLOW_LIVE=true`.
2. ★ Seller data in Admin → Settings (SIRET, VAT number or 293 B exemption, email, phone, mediator), Kbis must cover online retail, SaaS and renting out shop space (guide to send to the seller: `docs/legal/fr/Guide-Kbis-WEGO-SHIIIP.pdf`, only on the owner's computer because this repository is public); a lawyer reviews the texts, then publish them.
3. ★ Shipping zones and prices; real products with photos.
4. ★ Vercel Pro before taking real payments: Vercel's terms allow the free plan only for personal or non-commercial use.
5. Check that `/admin/launch` shows the row "Database" green.
6. ★ Licence proofs, or switch the assets off (`NEXT_PUBLIC_CHRISTMAS=off`; music and trolley need a replacement).
7. ★ Giveaways: only France is preselected; other countries have their own formalities.
8. Analytics domain, alert webhook, uptime monitor, admin two-factor, Supabase server key (needed to delete accounts completely).
