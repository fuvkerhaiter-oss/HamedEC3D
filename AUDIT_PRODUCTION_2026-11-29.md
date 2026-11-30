# WEGO SHIIIP — Production audit (live site, 2026-11-29)

**What was tested:** https://www.wegoshiiip.com, the live deployment of GitHub `main` @ `d86a148` ("wego doors"). Local code is identical.

- **Read-only on production:**
  - page and API requests;
  - a cart line in my own browser (cleared afterwards);
  - shipping-quote requests;
  - automated accessibility scans;
  - performance timing;
  - the public GitHub Actions results.
- **Nothing was changed:** no order, payment, account or data, and no admin login.

Evidence labels: **[LIVE]** observed on production · **[CODE]** read in the repository · **[EST]** estimate.

---

## 1. Rating

| | 27 Nov (live) | **29 Nov (live)** |
|---|---|---|
| Raw average (33 categories) | 4.6 | **4.9 / 10** |
| Weighted (early-stage model) | 4.1 | **4.6 / 10** |
| Stage | Functional MVP, can't sell | **Functional MVP, can't sell (safely closed)** |

**Overall technical readiness:** 6 / 10.
**Commercial readiness:** 1 / 10. Nobody can buy anything, there's no traffic data, and 0 paying renters.

The weights are the same as in earlier audits:

| Group | Weight |
|---|---|
| Product/market | 35% |
| Readiness | 35% |
| Engineering | 20% |
| Design/go-to-market | 10% |

**Why the score went up:**
- Sample products are gone from the store.
- The GTA 6 and PS5 models are gone (404).
- The rental pricing is honest and the € / $ mix-up is fixed.
- Legal pages have no `[PLACEHOLDERS]`.
- The phone home page is fast (1.8 MB, largest content painted in 0.6 s).
- 11/12 accessibility scans pass with 0 serious violations.
- Security headers are complete.
- `/api/health` is live.

**Why it isn't higher:**
- The store still can't sell.
- The seller identity on the legal pages is fake.
- CI fails on every push.
- Multiplayer voice was switched on by accident.
- The desktop home page downloads 18.7 MB.
- Analytics is off.
- No customers, revenue or traffic data.

| Area | Score | Evidence |
|---|---|---|
| Product concept | 4 | Unchanged: the 3D store is unproven as a sales driver |
| Problem-solving value | 3 | — |
| Feature completeness | 6 | Rich feature set; checkout closed |
| Functional reliability | 5 | Fails closed correctly [LIVE]; CI red |
| Frontend | 7 | Mobile 1.8 MB / LCP 0.6 s / no overflow [LIVE] |
| Backend | 7 | — |
| Architecture | 6 | Function region matches DB (us-east-1) |
| Code quality | 7 | — |
| UI design | 6 | Clean, consistent; one product makes the store look empty |
| UX | 6 | Good mobile flow; **customers add to cart and only learn at checkout that buying is closed** |
| Branding | 5 | Pet product filed under "Household"; supermarket signs (Pantry/Snacks) vs pet store |
| Accessibility | 7 | Axe A/AA: 11 pages × viewports with 0 serious/critical [LIVE] |
| Mobile | 7 | [LIVE] |
| Performance | 6 | Mobile excellent; **desktop home 18.7 MB** [LIVE] |
| Security | 6 | Headers/RLS/CSRF fine; **multiplayer P2P on**, repo public, MFA enrolment unknown |
| Scalability | 5 | — |
| Database design | 7 | — |
| API design | 6 | — |
| Testing | 5 | 274 unit / 83 integration / e2e exist, but **CI red on every push** = not enforced |
| Maintainability | 5 | Several sessions editing the same folder at once |
| Reliability/ops | 5 | Health check live; alerts/uptime unknown; analytics off |
| Onboarding | 5 | — |
| Customer experience | 3 | Can't buy |
| Pricing | 4 | Honest intro pricing [LIVE] |
| Monetisation | 3 | 1 product, 1 free renter, 0 € revenue |
| Market | 4 | — |
| Positioning | 3 | — |
| Differentiation | 5 | — |
| Marketing readiness | 3 | SEO fine; **no analytics** |
| Sales readiness | 1 | `checkout:false` |
| Production readiness | 3 | — |
| Trust | 3 | **Fake VAT/REA on the legal pages** |
| Overall | 4 | — |

---

## 2. Problems found (most severe first) and how to fix each

### CRITICAL

**C1. The legal pages show a fake seller identity.** [LIVE] `/pages/terms`:
> operated by WEGO SHIIIP … Via Pollari 82, Italy, VAT number **IT12345678901**, company register (REA) **1234567**

- `12345678901` and `1234567` are sequential dummy numbers.
- `IT12345678901` fails the official Italian VAT check digit: the last digit would have to be 3, not 1.
- The address has no postcode or city.
- "WEGO SHIIIP" is not a legal company name (it needs S.r.l., ditta individuale, …).
- Publishing an invented VAT number is worse than a placeholder: it misleads customers and the tax authority.
- The legal gate let it through because it only looks for `[BRACKETS]`, TODO, and so on.

*Fix (you):* enter your real legal name, full address, P.IVA and REA in **Admin → Settings → Seller details** and in Terms, Privacy, Returns and Legal notice. If the company isn't registered yet, don't publish numbers: keep checkout closed.
*Fix (code, I can do it):* make the legal gate validate the Italian P.IVA check digit, refuse sequential or repeated dummy numbers, and require a postcode and city in the address.

**C2. The store can't take any order.** [LIVE]
- `/api/health` returns `"checkout":false`.
- The shipping quote returns 422 "We can't ship to IT / DE / FR / ES / US yet".
- The checkout page says "Checkout is coming soon".

*Fix (you):* **Admin → Shipping prices**: create zones (e.g. Italy `IT`; EU with the codes you serve; USA `US`) and add methods priced in EUR for EU and USD for the US, using prices from your supplier or carrier. Then make one Stripe test-mode order on a preview deploy, then one live order and refund it.

**C3. GitHub CI has failed on every recent push** (`d86a148`, `6afe265`, `711b05c` …). [LIVE, GitHub Actions]
- It stops at **"Run npm run typecheck"**, so lint, tests, build and e2e never run on GitHub.
- Cause, reproduced in a clean clone: `next-env.d.ts` is git-ignored and points to `.next/types`, which only exist after a build. A fresh checkout has neither, so all `.webp` image imports fail with 8 errors.

*Fix (code, verified):* change the `typecheck` script in `package.json` to `"next typegen && tsc --noEmit"`. In the clean clone this goes from 8 errors to 0.

### HIGH

**H1. Multiplayer and peer-to-peer voice are ON in production.** [LIVE + CODE]
- The home page says "you join a room with up to 10 shoppers".
- `multiplayerEnabled()` in `src/features/store3d/multiplayer/rooms.ts` was changed to `return flag !== "off"`, so it's on everywhere unless explicitly turned off. Its own comment still says "OFF in production unless the owner turns them on". The unused `_nodeEnv` parameter (a lint warning) shows the change was accidental.
- Risk: WebRTC shows every participant's IP address to strangers, there's no TURN relay, and there's no server-side moderation, on a family-branded site. Your privacy policy does mention voice and peers (16/8 mentions), so it's partly disclosed.

*Fix:* if you didn't mean to enable it, restore `return flag === "on" || nodeEnv !== "production";` (one line, I can do it). If you did mean it, add a TURN relay (`NEXT_PUBLIC_TURN_URL/USERNAME/CREDENTIAL`), keep voice opt-in, and add a way to report and mute people.

**H2. The desktop home page downloads 18.7 MB.** [LIVE, 1024 px]
- 8.2 MB of 3D models are preloaded in the background, including the Christmas tree, decorations and sleigh.
- **7.4 MB is three raw PNGs:**
  - `/images/xmas/merry-christmas-market.png` (2.5 MB)
  - `/images/xmas/corgi-promotion.png` (2.4 MB)
  - `/images/xmas/corgi-updates.png` (2.4 MB)
- They're served uncompressed, outside Next's image optimiser.
- The page never went "network quiet" within 90 s in the automated test.

*Fix (code):* convert the three PNGs to WebP at ≤ 1600 px (about 150–300 KB each), and preload only the core store on the home page, not the seasonal models.

**H3. Customers can add to cart but can't pay.** [LIVE] Product pages and the catalog show "Add to cart" while the checkout says "coming soon": a broken promise at the last step.

*Fix (code):* while `checkout` is closed, show a small banner on product pages and in the cart ("Online ordering opens soon"), or change the button. Or, better, fix C2.

**H4. The public GitHub repository exposes history.** [LIVE: the GitHub API answers without login]
- Anyone can read the code and every past commit, including the removed GTA 6 / PS5 files and the old chat-log mentions.
- No live secrets were found in history (checked earlier).

*Fix (you):* make the repo **private** (GitHub → Settings → General → Danger zone → Change visibility). Rewriting history is optional and destructive.

### MEDIUM

**M1. Analytics is off.** [LIVE] No events reach `/stats` (only the internal visitor log). You can't measure 3D-vs-catalog or conversion.

*Fix (you):* create a Plausible site and set `NEXT_PUBLIC_PLAUSIBLE_DOMAIN=wegoshiiip.com` in Vercel, then redeploy.

**M2. SHOP 01 (your rental) shows "RESERVED", and the shop is closed.** [LIVE]
- The brand name is `null` (sign name not approved) and there's no storefront (not opened, or no published product).
- The logo and the Shrikhand font are set correctly.

*Fix (you):* Admin → Rentals → approve the sign. In `/seller`, publish at least one product and press "Open my shop".

**M3. Christmas music licence is unknown.** [LIVE] `/audio/xmas/christmas-song.mp3` (3.9 MB) is served and plays in the store, and `ASSET_INVENTORY.md` has no licence for it. The supermarket, trolley and Christmas models are also still "UNKNOWN" there.

*Fix (you):* record the licence or swap to royalty-free music. If unsure, set `NEXT_PUBLIC_CHRISTMAS=off`.

**M4. The catalog has one product, filed under "Household".** [LIVE] One item makes the store look empty and hurts trust and SEO.

*Fix (you):* add 10–20 real products (photo + description of 40+ characters are now required to publish) with pet categories.

**M5. Unverified operational settings** (need your Vercel/Supabase access):
- admin MFA enrolled;
- `ADMIN_REQUIRE_MFA` set;
- `OPS_ALERT_WEBHOOK_URL` set;
- an uptime monitor on `/api/health`;
- whether the free-rental confirmation email works (the admin showed an error after saving on 28 Nov).

*Fix (you):* run `npm run check:env` with the production values, and check Vercel → Logs for `[admin action]`.

### LOW

- 4 lint warnings (unused variables: `SignFontPicker.tsx`, `ShopSign.tsx`, `rooms.ts`).
- The CSP still allows `'unsafe-inline'` scripts (known trade-off).
- Your local Supabase CLI is linked to the old project `xnmgiluewsjbaqlhlfim`. Re-link it to `xgplrcvnpzjczsfnxcge` so future `db push` goes to production.

---

## 3. What is good on production (verified)

- **Security headers:** CSP, HSTS (preload), X-Frame-Options DENY, nosniff, Referrer-Policy and Permissions-Policy are present. The dev payment simulator and local media routes are closed.
- **Fails closed:** with no shipping set up, checkout refuses honestly instead of taking money it can't fulfil.
- **Clean-up done:** the samples are hidden, the trademarked models return 404, and rental pricing is honest and in the right currency.
- **Phone experience:**

  | Measure | Result |
  |---|---|
  | Page weight | 1.8 MB |
  | Requests | 42 |
  | Largest content painted | 0.6 s |
  | Sideways scrolling | none |
  | Navigation | clear catalog-first headline |
- **Desktop speed:** first byte 60 ms, largest content painted 0.3 s, no layout shift.
- **Accessibility:** 11 automated scans pass with 0 serious or critical violations (home on phone; catalog, checkout, rent-a-shop, contact and terms on both). The desktop home scan timed out on network activity; see H2.
- **SEO:** sitemap (15 URLs, samples excluded), robots, canonical, Open Graph and 3 JSON-LD blocks on the product page.

---

## 4. Do this, in order

| # | Who | Action | Time |
|---|---|---|---|
| 1 | Code | CI: `typecheck` → `next typegen && tsc --noEmit` | 5 min |
| 2 | Code | Multiplayer default back to off (unless intended) | 5 min |
| 3 | Code | Legal gate: Italian VAT checksum + dummy-number + address checks | 30 min |
| 4 | Code | Christmas PNG → WebP; don't preload seasonal models on home | 30 min |
| 5 | Code | "Ordering opens soon" notice on product/cart while checkout is closed | 20 min |
| 6 | You | Real seller identity in Settings + legal pages (lawyer review) | external |
| 7 | You | Shipping zones and prices | 1 h |
| 8 | You | Make the GitHub repo private | 1 min |
| 9 | You | Plausible domain, alert webhook, uptime monitor, MFA enrolment | 30 min |
| 10 | You | Stripe test order on a preview, then one live order + refund | 1 h |
| 11 | You | Approve the SHOP 01 sign, publish a product, open the shop | 10 min |
| 12 | You | 10–20 real products; music/model licences | days |

After 1–7 and 10, the store can actually sell. Expect the weighted score to reach about 5.5. Beyond that, the score depends on real orders and traffic, not code.
