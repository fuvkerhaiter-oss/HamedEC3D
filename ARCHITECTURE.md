# Architecture — WEGO SHIIIP.

## Stack
| Layer | Choice | Purpose |
|---|---|---|
| App | Next.js (App Router), React, TypeScript strict, Tailwind | Pages, API routes, SSR |
| 3D | three, @react-three/fiber, @react-three/drei | Store scene, controller; collision = small top-down solver (`store3d/collision.ts`, flat floor + boxes) instead of a physics engine (saves ~0.8 MB) |
| Client state | zustand | UI + cart mirror (server is source of truth) |
| Validation | zod | All API input |
| Backend | Supabase (Postgres, Auth, Storage, RLS) via @supabase/ssr | Data, auth, GLB/image storage |
| Tests | node:test via tsx (unit), Playwright (e2e) | No heavy test framework needed |

## Folder layout
```
src/
  app/(site)/          landing, catalog (header/footer layout)
  app/store/           full-screen 3D store
  app/api/cart/price   server-side cart pricing
  components/          Providers, ProductCard, CartButton, MarketSwitch
  features/store3d/    layout.ts (pure), StoreScene, Player, Interactor, interactables, ui-store, hud/*
  features/cart/       cart store (ids+qty only), priced-cart hook, CartDrawer
  lib/catalog/source   Supabase catalog loader (+ source-map.ts pure mapping)
  lib/money.ts         integer minor-unit money (DONE)
  lib/catalog/         types + mock catalog (DONE) → Supabase reader (Phase 2)
  lib/cart/pricing.ts  server-side pricing/stock/discount/tax (DONE)
  lib/orders/          state machine + audit (DONE)
  lib/suppliers/       adapter contract, retry/timeout, idempotent fulfillment, mock (DONE)
  lib/payments/        provider contract, dev simulator, webhook handler (DONE)
supabase/migrations/   SQL migrations + RLS (Phase 2)
tests/unit, tests/e2e
```

## 3D
- `/store` loads the canvas lazily (`next/dynamic`, `ssr:false`); the site never waits on 3D.
- Capability check (WebGL2, device memory, reduced motion) → fallback to `/catalog` grid.
- One building, all code: entrance hall (`env/hall.ts` plan + `hall/`), mall with 40 rental shops on Golden and Garden Avenue, Fountain Court and pet park (`env/mall.ts` plan + `mall/`). The plans are plain data (rooms, doors, obstacles) shared by scene, collisions, map and tests.
- Static parts are merged (`Baked.tsx`), details appear only nearby (`<Near>`), floors mirror every other frame (`mall/reflection.ts`).
- Own products stand in four wall niches (W1–W4) by category; tenants' products in their shop.
- **Characters** (`store3d/avatar`): everything is code, no model files. `outfits.ts`, `extras.ts` (hats, backs) and `body.ts` build one skinned mesh per look (`build.ts`, shared and counted, detail `q`); `rig.ts` has the joints, `dances.ts` the movements as pure functions of time (feet are placed, knees worked out). One material (`material.ts`), one draw call each. A character does what its owner writes into its `Life`, without renders. New piece: add it to `lib/club/wardrobe.ts` and draw it under the same id; `tests/unit/avatar.test.ts` checks shape, floor and joints.
- **Wardrobe** (`lib/club/wardrobe.ts` rules, `lib/club/looks.ts` database, `store3d/wardrobe` fitting room and dances): pieces open by level or by points *earned*. The server checks every saved look; the browser's own copy (`mm-look`) only decides what the visitor sees of themselves. Other shoppers' live looks come through the shared room and are cleaned, not verified.
- **Champions' stage** (`hall/Champions.tsx`, built into the left wall next to the till) and **magic mirror** (`hall/Mirror.tsx`, right wall, opposite); places in `env/hall.ts`, the middle of the hall stays free: the ten members with the most points who asked for it (consent, own stage name, admin can take a name down). Cached with the pages, expired when someone steps on or off, else at most an hour old. Free places show shop-window figures, never invented members.
- **Picture** (`picture.ts`, `ViewQuality.tsx`): how sharp the store is drawn is found by trying (up when there is power to spare, down when it stutters, and back when fewer points didn't help); nothing is judged while the mall is being built. The view is 101° wide at most.
- Dancing is seen from outside: `Player` moves the camera back and keeps the shopper's place in `self.ts`; whoever needs that place reads it there while `self.shown > 0`.
- Map (`features/mall-plan`, `store3d/map`): the whole mall, search, "Show me the way" with arrows on the floor. Deep links `/store?shop=…`, `?at=…`, `?map=1`, `?wardrobe=1`, `?wardrobe=champions`.
- Loading screen (`hud/LoadingScreen.tsx`): the front doors open with the real loading progress, once.
- Start-up (`Backstage.tsx`, `SceneReady`): material programs are built in parallel before anything is drawn; hall first, then the avenues, then Christmas. Two rules: the number of lights never changes, and parts that arrive later are wrapped in `<Backstage>`. Breaking either brings back freezes of 5–15 s.
- Products on shelves: `<Instances>` per GLB; products without a real GLB render a labelled placeholder box.
- Interaction: one `InteractionManager`; a center-screen raycast (crosshair) + max range picks exactly one target, shows one prompt, `E` triggers it.
- **First-person**: pointer-lock mouse look, own small solver (`collision.ts`, circle + trolley against boxes, no physics engine), eye height ~1.66 m, WASD + Shift run, touch sticks on phones. Esc releases the pointer; panels pause input.

### Rooms (`store3d/multiplayer`)
Up to 20 people per room see each other walk, dance and fill their trolleys, and can talk.
- **Relay**: `tools/cloudflare/wego-rooms.js`, a Worker with one Durable Object per room in the shop's own Cloudflare account. Browsers talk only to it, never to each other (a unit test forbids WebRTC here), so nobody sees another person's internet address. First room with a free seat (20, 40 rooms). It stores nothing and sleeps while nobody moves; what it knows about a person travels with their connection. Free plan: 100,000 requests a day, 20 messages count as one; then the store goes on without rooms until midnight UTC.
- **Browser**: `wire.ts` (messages and voice format, pure), `net.ts` (state, connection), `voice.ts` + `public/voice/worklet.v1.js` (microphone and voices beside the picture; the file is cached for a year, so a change needs a new name), `RoomHud.tsx` (V microphone, P people). Steps go out at most five times a second and only while moving; silence is not sent.
- **Mute**: anyone can mute anyone or everyone; the relay then doesn't send that voice to them. Muted by more than half of the others (at least two) = passed on to nobody.
- People arrive spread over the entrance (`arrival` in `env/hall.ts`), and someone standing on the camera isn't drawn.
- Address: `rooms.ts` (live website only; elsewhere `NEXT_PUBLIC_ROOMS_URL`, with `npm run rooms:local`). `NEXT_PUBLIC_MULTIPLAYER=off` closes all rooms.
- Deploy the relay: upload the file as Worker `wego-rooms` with the bindings ROOM (Durable Object class `Room`, SQLite, migration v1) and ORIGINS (the websites that may connect, separated by commas), workers.dev address on. `tests/unit/store-rooms.test.ts` runs the same file behind `tests/helpers/rooms-server.ts`.

## Landing page
- `features/home/MallWalk.tsx`: a film of the mall that follows the scroll. `film/player.ts` decodes frames ahead of the scroll (WebCodecs, `<video>` as fallback) while the file is still downloading, `film/glide.ts` smooths the motion. One still picture at first paint, the film loads after the visitor's first move; reduced motion and data saver get pictures only.
- `BrandShop` / `ShopStage`: type a brand, see it on a real 3D shop. `PracticeWheel`: the club's wheel without points.

## Staying inside the hosting plans
Rules that keep Supabase and Vercel usage low. Breaking one usually costs more than any feature saves.
- **Files**: visitors never load from Supabase. Uploaded photos, logos, TV slides and 3D models come from `/media/[w<width>/]<bucket>/<key>` (`lib/media/url.ts`, `deliver.ts`): resized once, then kept by the CDN and the browser. Use `MediaImage` or `resizedImageUrl`, never a storage address. Names are never reused, so nothing has to be cleared.
- **`public/`**: kept for a year by browsers. A changed file needs a new name (`tests/unit/public-assets.test.ts`).
- **Pages and data** (`lib/cache/public-data.ts`): kept for an hour or longer and rebuilt when something changes. Every action that changes public data must call `expirePublicData(...)` with the right tag.
- **Links**: `@/components/SmartLink`, never `next/link` (lint rule; it loaded 11–20 other pages per view): pages load ahead only when the visitor points at a link.
- **`src/proxy.ts`** runs only for the API, signed-in areas, sent forms and visitors with a sign-in cookie.
- **Film**: loaded in 2 MB parts, only as far as the visitor scrolls (`film/player.ts`).
- **Uploads**: photos become WebP, at most 2000 px / about 400 KB (shop renters 1600 px / about 220 KB). New places that store files must be added to `filesInUse` (`lib/admin/services/images.ts`), or the weekly cleanup deletes their files.
- **Deployments**: only `main` deploys, and not when only documents, tests or tools changed (`vercel.json`, `tools/ops/needs-deploy.mjs`).
- **Watch** (`lib/usage`, Admin → Limits & savings): measured every night after the cleaning; warnings from 70 %, saving mode from 80 % of a visitor limit (no film, smaller shelf photos), uploads stop at 95 % of the file storage.

## Markets
- Seller based in France (`HOME_COUNTRY`); sells to EU-27 (EUR, VAT-inclusive prices) and USA (USD, tax-exclusive). `src/lib/markets.ts`.
- Tax rates live in `tax_rates` (per country / US state) and must be confirmed by the accountant (EU OSS, US nexus). Stripe Tax is an alternative later.

## Commerce rules (enforced in lib/)
- Money: integer minor units + currency; never floats.
- Client sends only `{variantId, quantity}`; server reprices with `priceCart`.
- Order status changes only via `transitionOrder`; `paid` needs verified payment id, `shipped` needs carrier + tracking.
- Order items snapshot name/SKU/price at purchase.

## Data model — `supabase/migrations` (written + tested locally, not yet pushed)
profiles, user_roles · categories, products, product_variants, variant_prices (EUR+USD), product_images, product_3d_assets, inventory, tax_rates · carts, cart_items · addresses · orders, order_items (snapshots), order_status_events (audit) · payments, payment_events (UNIQUE provider_event_id) · suppliers, supplier_credentials (service-role only), supplier_products, supplier_orders (UNIQUE idempotency_key), shipments · discounts, discount_redemptions · store_layout · admin_audit_logs.
RLS: customers read/write only their own rows; admin via `user_roles`; credentials never readable from any client. DB triggers enforce order transitions, immutable order amounts/items, append-only audit. Stock via `reserve_inventory`/`commit_inventory` (server only).

## AI assistant (Goldie)
Open language models, our own loop (`src/lib/agent/`), for shoppers (site + 3D store), shop renters (`/seller`) and the owner (`/admin`, needs the right "analytics.view"). Off until switched on in Admin → AI assistant (which first asks the model a test question).
- **Who answers** (`modelLines` in `model.ts`; the next one when one turns us away), all **without a key**, because Vercel signs every request of the site (`x-vercel-oidc-token`): 1. NVIDIA Nemotron 3.5 Super through Vercel's AI Gateway, as soon as a payment card is on file at Vercel ($5 a month free, about 0.2 cents an answer, no automatic top-up). 2. Google Gemma 4 on the free daily part (10,000 neurons) of the shop's own Cloudflare account, through the Worker `tools/cloudflare/goldie-brain.js`, which checks that signature. The free part stops for the day instead of costing money.
- **On this computer**: `NVIDIA_API_KEY`, NVIDIA's trial service. Its terms forbid real visitors and personal data, so a deployed site ignores it.
- **Deploy the Worker**: script name `goldie-brain`, bindings `AI` (Workers AI), `MODEL`, `VERCEL_TEAM`, `VERCEL_PROJECT` (plain text); a `TEST_TOKEN` secret only while running `BRAIN=free npm run agent:exam`, then remove it.
- **Goldie in the 3D store** (`features/store3d/goldie/`): a balloon dog in moving parts (`dog.ts`), his mind (`Goldie.tsx`: always at the shopper's side, in view and out of the way (`heel.ts`), sits and listens while someone types, runs ahead on the route finder's way, waits, sits down at the goal) and his speech bubble (`GoldieSays.tsx`, placed by `bubble.ts`; it also speaks the assistant's answers). A goal is one short text (`lib/store-guide.ts`: `product:slug`, `shop:shop-2[:product]`, `place:wheel`); it comes from the tool `guide_in_store`, from the button "Goldie, take me there" on every product card, or from the link `/store?goldie=…`. What he tells at the shelf comes from the store's own data, not from the model. Key T talks to him.
- **Numbers and charts**: `tools/owner.ts` (`shop_numbers`: the services behind Admin → Analytics and Visitors), `show_my_numbers` for renters. The tool itself puts the chart on screen (`chart.ts`, drawn by `features/agent/ChartCard.tsx`; one series, one colour). `show_chart` lets the model draw, but only numbers that stand in something it looked up. Shoppers' Goldie has no tool for the shop's numbers.
- **Research** (`web.ts`, `tools/research.ts`): `search_web` asks Parallel, then Exa: both allow light use without an account or key (limits per person and per day in `research.ts`). Google offers nothing for this any more. General words only (`cleanQuery`), nothing is stored, sources are always shown. `interest_over_time` uses Wikipedia's official reader numbers.
- **Commands written as text** (`speech.ts`): the free model sometimes writes `show_products{…}` instead of calling the tool. That is held back from its first letter and carried out when it can be read.
- **Hides itself** (`health.ts`): when the host turns everyone away (no card, no credit, model gone), the setting `agent.paused` hides the button and the owner gets a notice. When only the free day is used up, it comes back by itself at midnight UTC. "Test Goldie now" or the nightly job brings it back; the owner's switches stay as they are.
- **Flow**: `/api/agent` (rate limits, session) → `answer.ts` (chat, daily limit, pressed buttons) → `brain.ts` (loop: think → tools → results → answer, ≤ 12 rounds) → one JSON event per line → `features/agent`.
- **Parts**: planner (`plan` tool, checklist on screen) · research (`search_help`, `search_products`…) · execution (tools) · security (below) · memory (`agent_memories`, signed-in people only) · reviewer (`review.ts`: amounts and links in an answer must come from something looked up, else it is taken back once).
- **Security**: who is asking comes from the session, never from the model; tools can't name a user or shop. Tools with `confirm` only prepare a change (`agent_actions`); it runs once, after the person presses the button. Texts from brands and customers are data; the system channel only holds our own words. No web browsing, no code, no payments.
- **Add a tool**: `defineTool` in `agent/tools/*`, add it to the list. Give it `confirm` when others can see the result or it is hard to undo. A running chat goes on with the newest instructions, tools and lessons (`renewConversation`), and is told once that it has learned something; its stored messages are never changed, only added to, so the host can reuse what it already read.
- **Logo**: `docs/brand/goldie/` (SVG), editable in Figma: https://www.figma.com/design/Diz0NHmAAtmOmVOmQxXnxU
- **Tests**: `tests/helpers/fake-model.ts` plays the model's host (unit, integration, e2e; no key, no cost). `npm run agent:exam` puts the real model through 43 situations (free; `-- all 3` repeats each three times). Run it after every change of instructions, tools or model.

## Suppliers
`SupplierAdapter` declares `capabilities`; unsupported ops → manual fallback. `submitToSupplier` reserves an idempotency key before calling the supplier, retries only retryable errors, and sends timeouts to manual reconciliation (never blind resubmits). Real adapters only with real API docs + credentials.

Shop renters don't use this engine: they import products from their own store or a file (`lib/tenants/import/`) and keep private supplier details per product. Orders stay in their own store, or come through our checkout for renters:
- **Renters' checkout** (`lib/tenants/checkout/`, `lib/payments/connect.ts`): the renter is the seller, shoppers pay on the renter's own Stripe account (Connect direct charges), the platform's commission is Stripe's application fee. Global switch `store_settings["tenants.checkout"]` (off by default; no new table is read while it was never on).
- `/buy/[productId]` → `POST /api/shop-checkout` (ids and quantities in, prices from the database) → Stripe → `/api/webhooks/stripe-connect` (own secret, deduplicated, re-reads the session at Stripe, checks account, amount, currency and test/live) → `tenant_orders`. Status changes only through `move` in `orders.ts` (states in `rules.ts`).
- **Commission and withdrawals**: `fees.ts` (pure: rates, 15 days' notice before an increase, exact cents) and `wallet.ts` (balance = sums over the orders; withdrawals). Every order stores its own rates, amounts and waiting time. Setting `store_settings["tenants.fees"]`; without it nobody can sell. Money unlocks when the order was sent, has no open problem and its waiting time is over. A withdrawal is reserved in the database BEFORE Stripe is asked; no answer = still reserved, asked again with the same key for 23 h, then a human looks. After refunds `settleCommission` returns the matching commission (daily retry). Money older than 75 days is sent out by itself (Stripe allows 90).
- Local: the payment simulator also plays Connect (`/dev/shop-payment`).

## Payments
`PaymentProvider` interface (session, verifyWebhook on raw body, status, refund). **Stripe** (`lib/payments/stripe.ts`, REST via fetch): Checkout Session for the server-computed total, Stripe-Signature verification, events `checkout.session.completed` / `async_payment_succeeded|failed` / `charge.refunded`. Live keys refused unless `allowLive`. Dev simulator remains for offline work. `handlePaymentWebhook`: verify → dedupe event → re-verify PaymentIntent with Stripe (status + amount received) → match amount → transition → record actual fee/net from the balance transaction (`lib/payments/financials.ts`; cron backfills). Refund events settle each local refund by id/metadata. **Fulfillment gate**: `lib/orders/fulfillment-eligibility.ts` (verified webhook-paid, succeeded payment for the full total, not (being) fully refunded, re-checked with Stripe right before fulfillment; fails closed) + DB triggers `orders_fulfillment_gate` / `supplier_orders_fulfillment_gate`.

## Admin dashboard (2026-11-21)
- **Data access**: server-only `postgres` client (`src/lib/db/client.ts`, `DATABASE_URL`, bigint → safe-integer numbers). Admin services in `src/lib/admin/services/*` take a `Db` (pool or transaction) so they compose atomically; pure rules live in `lib/shipping/quote.ts`, `lib/suppliers/split.ts`, `lib/coupons/validate.ts`, `lib/fx.ts`, `lib/finance/profit.ts`, `lib/csv.ts`.
- **Catalog source**: `getCatalog()` prefers `DATABASE_URL` (`lib/catalog/sql-source.ts`, same row shape as PostgREST → shared `mapProductRow`), then Supabase REST, then mock. Admin edits `revalidatePath` `/`, `/catalog`, `/store`.
- **Auth**: `admin_users` / `admin_sessions` (separate from storefront `auth.users`), scrypt, sha256-hashed session tokens, lockout. `lib/admin/guard.ts`: `requirePage(permission)` on every page, `adminAction(permission, zodSchema, fn)` on every mutation, `requireApi` for CSV routes. Append-only `admin_activity_log` with before/after.
- **Orders**: `createOrder` (server pricing, coupon, shipping, tax rate required, fx snapshot, `reserve_order_inventory` all-or-nothing) and `transitionOrderInDb` = `transitionOrder` (TS rules) + DB `transition_order` (lock + audit; trigger re-checks) + inventory effects (`settle_order_inventory`: release on cancel/failed payment/refund, commit on ship). Admins can't set `paid`/`refunded` by hand.
- **Fulfillment**: paid order → `createSupplierOrders` splits by primary supplier mapping into idempotent `supplier_orders` (+ `supplier_order_items`); manual mode records the supplier ref; all submitted → `submitted_to_supplier`; shipment with real tracking → `shipped`.
- **Payments**: `/api/webhooks/[provider]` → `handlePaymentWebhook` + `pgWebhookStore` inside ONE transaction (dedupe row rolls back if applying fails). Refunds only through the provider (or recorded as manual with the provider's reference).
- **3D**: `product_shelf_placements` (face pin, priority, hidden) extends `buildStoreLayout`; `store.stock_all_faces` setting.
- **Local Postgres**: `tools/db/embedded.ts` (embedded-postgres + `supabase/local/supabase_stubs.sql` + migrations) for dev, integration tests and e2e.
