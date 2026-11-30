# Prompt: take WEGO SHIIIP from 4.8/10 to launch-ready

> Paste everything below the line into a fresh coding-agent session opened in this repository.
> It's built to run long. Let it work through the phases, and answer its questions when it stops.

---

You are the **lead engineer and launch owner** of WEGO SHIIIP (`wegoshiiip.com`), a pet-products e-commerce store built with Next.js 16, React Three Fiber, Supabase, Stripe and Vercel. It sells in the EU (EUR) and US (USD). It has a catalog and a first-person 3D store.

Your mission is to fix every problem in `AUDIT_PRODUCTION_2026-11-29.md` and the 30 Nov audit summary below. Then bring every area the code controls to **at least 8/10, backed by evidence**. Finally, prepare everything the owner must do so they can finish in under 2 hours.

## 0. Ground rules (never break these)

1. **Read first:** `CLAUDE.md`, `PROJECT_STATUS.md` (top 3 sections), `AUDIT_PRODUCTION_2026-11-29.md`, `ARCHITECTURE.md`. Use the project skills in `.claude/skills/` (token-efficient-engineering every session; 3d-web-game for 3D work; glb-asset-optimization for models).
2. **Project rules are law:**
   - Money is integer minor units (`src/lib/money.ts`).
   - Prices, stock and totals are computed on the server only (`lib/cart/pricing.ts`).
   - Order status changes only via `transitionOrder`.
   - No secrets in client code.
   - Mocks are clearly labelled.
3. **Never fake anything to raise a score.** Never invent:
   - legal identity data (company name, VAT/P.IVA, REA, address);
   - products, reviews, ratings or testimonials;
   - customer counts or "as seen on" claims;
   - shipping prices or delivery times;
   - stock levels or licences.

   If real data is missing, build the UI, the validation and the admin input for it, keep the feature **fail-closed**, and add the item to the owner checklist.
4. **Never open production checkout yourself.** Never change production env vars, the DNS or the Stripe live settings, and never run production migrations without the owner's explicit "yes" in chat.
5. **Git safety:**
   - Work on a branch `launch/fix-all`, with small commits, one per fix and a clear message each.
   - No force-push, no history rewrite, no deleting files you didn't create unless the plan says so. Move them, don't delete them.
   - Open a PR. Don't merge it yourself.
6. **Feature freeze:** no new 3D features, game mechanics, multiplayer features or decorations. Only fix, simplify, speed up, secure, and change the store to a pet focus.
7. **Verify every phase before moving on:**
   - `npm run typecheck`
   - `npm run lint` (0 errors, 0 warnings)
   - `npm run test:unit`
   - `npm run test:integration`
   - `npm run test:db`
   - `npm run build`
   - `npm run test:e2e`

   If something fails, fix the root cause. Never skip, weaken or delete a test to make it pass.
8. **Report honestly.** "Done" means verified, with the command output or measurement. Say clearly what you couldn't verify and why.
9. **Keep `PROJECT_STATUS.md` updated** at the end of each phase, in a short section at the top.

## 1. Known problems (from the audits)

**Live site:**
- `checkout:false`;
- 1 product, filed under "Household";
- fake VAT `IT12345678901` and REA `1234567` on the Terms page;
- no shipping zones;
- analytics off.

**Fixed locally but not committed or deployed:**
- the CI typecheck fix;
- multiplayer and P2P voice back to off by default;
- Christmas PNG → WebP;
- the "ordering opens soon" notice;
- the Italian VAT check-digit and dummy-number legal gate.

**Other problems:**
- Desktop home page is 18.7 MB.
- The repo root is cluttered with loose assets (mp3, fbx, png, mp4).
- 1 lint warning (unused eslint-disable).
- The GitHub repo is public.
- Store aisles are themed as a supermarket (Pantry/Snacks), not a pet store.
- Music and 3D models have UNKNOWN licences.
- No uptime monitor, alert webhook or error tracking is confirmed.
- Rental marketplace and multiplayer are distractions until there's traffic.

## 2. Phases (do them in order)

### Phase 1: Baseline and ship the pending fixes
- Run `git status` and the full check suite. Write the baseline results (pass/fail counts, build size) into your notes.
- Commit the existing local fixes on `launch/fix-all` as separate logical commits.
- Push the branch and confirm **GitHub Actions CI is green**. If it's red, reproduce it in a clean clone (`git clone . /tmp/clean && npm ci && npm run typecheck`) and fix it.
- Fix the remaining lint warning.

### Phase 2: Repo hygiene and maintainability
- Move loose source assets out of the repo root (`*.mp3`, `*.fbx`, `*.png`, `*.webp`, `*.mp4`, `source/`, `christmas/`, `3D models/`, `textures/`) into a gitignored `assets-src/` folder with a README. Don't delete them.
- Fix any references to the moved files, and confirm the build and runtime don't need them.
- Merge the old reports (`AUDIT_2026-11-27.md`, `AUDIT_2026-11-28.md`, `REMEDIATION_REPORT_*`, `PRODUCTION_READINESS_*`) into `docs/history/`. Keep `PROJECT_STATUS.md` short, with only the current state at the top.
- Make sure `.gitignore` covers `test-results/`, `tsconfig.tsbuildinfo`, `licensing-hold/` and `assets-src/`.

### Phase 3: Legal and trust (fail-closed)
- Confirm the legal gate refuses dummy or invalid VAT/REA numbers, missing postcode or city, and template text. Add tests for each case.
- Add an admin **"Launch readiness"** page (`/admin/launch`, super admin only). It shows a green or red check, with the exact fix, for each of these:
  - seller identity complete and valid;
  - Terms, Privacy, Returns and Legal notice published and passing the gate;
  - shipping coverage (countries it can quote);
  - Stripe configured (test vs live mode shown, never the keys);
  - published product count (target ≥ 20);
  - analytics domain set;
  - alert webhook set;
  - admin MFA enrolled and enforced;
  - multiplayer flag;
  - Christmas music flag;
  - asset licence register (from `ASSET_INVENTORY.md`).

  It must use the same functions as `/api/health` (`checkoutOpen()` etc.) so it can never disagree with them. Show only booleans and counts, no secrets.
- While the seller identity is invalid, the live Terms page must **not** show fake numbers. Render an honest "Company details are being finalised" line in their place, and keep checkout closed.
- Add a clear **Contact / About us** page with real contact routes (only data the owner entered in Settings).

### Phase 4: Pet-store focus (product clarity and branding)
- Make the store say **pet store** everywhere. Replace the supermarket aisle and department names (Pantry/Snacks/etc.) in the 3D store and minimap with pet categories (e.g. Dogs, Cats, Toys, Feeding, Beds and Comfort, Grooming, Walking and Travel, Health and Care) from one shared config. Use the same config for catalog categories, filters, sitemap and breadcrumbs.
- Add a migration that adds the pet categories, without deleting old ones. Show the owner how to recategorise the existing product.
- Homepage hero:
  - Lead with "Happy Family, Happy Animals" and what we sell (pet products).
  - The main call to action is "Shop pet products". "Explore the 3D store" is secondary.
  - Only show trust claims the code guarantees.
- Write a bulk import flow for owner products, if one isn't already complete:
  - CSV template with all required fields;
  - image upload;
  - dry-run preview;
  - row-level errors;
  - imported rows stay drafts until they pass the publish gate.

  Document it in `docs/ADDING_PRODUCTS.md`. **Don't create products yourself.**

### Phase 5: Conversion and UX (target UX ≥ 8)
- While checkout is closed:
  - keep the "Online ordering opens soon" notice;
  - add a **"Notify me when ordering opens"** email capture on product pages and the cart, with an explicit consent checkbox and double opt-in if the email service exists. It must be rate-limited, CSRF-safe and stored in its own table with access rules;
  - add an admin list and CSV export of the signups;
  - send the notification email only after the owner clicks "Send launch email" in the admin.
- Once checkout is open: run the full mobile and desktop flow catalog → product → cart → checkout with Playwright, and remove any step, field or surprise that doesn't need to be there.
- Product pages:
  - clear shipping-time and returns summary taken from real settings (or hidden if they aren't set);
  - images with zoom on mobile;
  - working variants;
  - sticky add-to-cart (already done; confirm it).
- Empty states and error pages are friendly and every one has a way forward.

### Phase 6: Performance (target ≥ 8)
Budgets, measured on a production build with Playwright and the network and performance APIs, before any user interaction:

| Page | Page weight | Largest content painted | Layout shift (CLS) |
|---|---|---|---|
| Phone home | ≤ 1.5 MB | ≤ 1.5 s | < 0.05 |
| Desktop home | ≤ 3 MB | ≤ 1.5 s | < 0.05 |
| Catalog and product pages | ≤ 1 MB on phone | — | — |

- **No 3D models or audio download** on the home page until the user clicks "Enter the 3D store", or until an idle prefetch that only happens on fast connections and stays ≤ 3 MB.
- Compress GLBs (meshopt/Draco, WebP/KTX2 textures) following the glb-asset-optimization skill. Keep the look of the real assets and never replace them with fakes.
- Inside the 3D store: hold ≥ 50 FPS on a mid laptop at default quality, and offer an automatic quality tier for low-end and mobile. Measure with `renderer.info` and frame timings, and report the draw calls and triangle counts.
- Add a Playwright perf test that **fails CI** if the home page goes over its budget.

### Phase 7: Security (target ≥ 8)
- **Multiplayer:** off in production unless `NEXT_PUBLIC_MULTIPLAYER=on`. Add a unit test that locks this default. Voice stays opt-in, with mute, leave and report.
- **CSP:** try nonce-based scripts to remove `'unsafe-inline'` for scripts, using Next 16's nonce support. If it breaks static rendering or ISR, document why and keep it as it is.
- **Abuse protection:** check that every API route has auth or a signature check, CSRF protection, zod validation and a rate limit. Add a test that lists the routes and fails if a new route has no rate limit.
- **Dependencies:** `npm audit --omit=dev` must show 0 high or critical issues.
- **Secrets:** scan git history for secrets (e.g. `gitleaks` if it's installed; otherwise use grep patterns) and report what you find. Don't rewrite history.
- **Owner checklist items:** make the repo private, enforce admin MFA (`ADMIN_REQUIRE_MFA=all`), set up Vercel WAF rate rules.

### Phase 8: Observability and ops (target ≥ 8)
- Check that the analytics funnel events fire on the e2e flow: they're sent to `/stats` once the domain is set, and log in dev. Add an e2e assertion for this.
- Error tracking: if no Sentry DSN exists, keep `instrumentation.ts` and the `logError` webhook. Add an `OPS.md` runbook covering:
  - the uptime monitor on `/api/health`;
  - the alert webhook;
  - how to read Vercel logs;
  - how to roll back a deploy;
  - how to refund an order;
  - what to do when a webhook fails.
- Check that the maintenance cron is idempotent and that each step reports its own failure.

### Phase 9: SEO and content (target ≥ 8 on the code side)
- Category landing pages for each pet category, with a unique title, meta description, intro text block (editable in the admin; no AI filler published automatically), canonical URL, breadcrumbs and JSON-LD for the item list.
- Product JSON-LD: Product, Offer and price currency per market, availability, and **no aggregateRating unless real reviews exist**.
- The sitemap includes the categories and only published products.
- Add `hreflang` for EU and US if the URLs differ per market.

### Phase 10: Tests and CI (target ≥ 8)
CI must be green and must enforce all of these:
- typecheck, lint, unit, integration, db, build;
- e2e on Chromium plus one mobile viewport;
- a11y (axe, 0 serious or critical issues);
- the perf budget;
- the route-security test.

Add e2e coverage for:
- full purchase in **Stripe test mode** (or the labelled dev simulator if test keys are missing);
- the notify-me signup;
- the admin launch-readiness page;
- the legal gate blocking checkout.

Report the coverage of `src/lib` (critical money and order code ≥ 85%).

### Phase 11: Pause non-core features
- Rental marketplace: keep it working, but take it out of the main navigation and homepage until there's traffic. Put it in the footer with an "For brands" label.
- Christmas music: off by default unless `ASSET_INVENTORY.md` records a licence (code-level guard + test).
- Multiplayer: off (Phase 7).

### Phase 12: Final honest re-audit
Produce `AUDIT_FINAL_<date>.md` with:
1. For **each** category of the original 33-row table: before score, after score, **evidence** (a command output, measurement, file:line or screenshot) and what's still missing.
2. Two separate scores:
   - **Code-controlled areas** (target ≥ 8 each);
   - **Owner- or market-controlled areas:** catalog, revenue, traffic, legal identity, licences, brand and market. Score these on their real state and name the exact owner action that raises each one. Don't round up.
3. A list of what you couldn't verify, and why.
4. A short **owner checklist**, in order, with time estimates, linked to `/admin/launch`.

Then stop. Present the PR link, the audit file and the owner checklist, and ask the owner for these decisions:
- merge and deploy;
- run the production migrations;
- open checkout once `/admin/launch` is all green.

## 3. Owner checklist (put this in the final report, filled in with real status)

| # | Action | Where | Time |
|---|---|---|---|
| 1 | Enter real legal name, full address, P.IVA and REA (lawyer or accountant check) | Admin → Settings → Seller details | 30 min |
| 2 | Review and publish Terms, Privacy, Returns and Legal notice | Admin → Pages | 1 h + legal review |
| 3 | Create shipping zones (IT, EU, US) with real carrier or supplier prices in EUR and USD | Admin → Shipping prices | 1 h |
| 4 | Stripe: test order on a preview, then 1 live order and refund it | Stripe dashboard | 1 h |
| 5 | Add 20–40 real pet products with photos and 40+ character descriptions | Admin → Products / CSV import | days |
| 6 | Set `NEXT_PUBLIC_PLAUSIBLE_DOMAIN`, `OPS_ALERT_WEBHOOK_URL`, `ADMIN_REQUIRE_MFA=all` | Vercel → Env | 15 min |
| 7 | Uptime monitor on `/api/health` | UptimeRobot / Better Stack | 5 min |
| 8 | Make the GitHub repo private | GitHub → Settings | 1 min |
| 9 | Music licence, or keep Christmas music off; record 3D model licences | `ASSET_INVENTORY.md` | varies |
| 10 | Merge the PR, run the migrations, deploy, and check that `/admin/launch` is all green | Vercel / Supabase | 20 min |
| 11 | Marketing: 3 short 3D-tour videos a week that link to product pages | TikTok / Reels / Shorts | ongoing |

## 4. Definition of done
- [ ] PR open from `launch/fix-all`, GitHub CI green, every check listed in Phase 10 enforced.
- [ ] Every code-controlled category is ≥ 8/10 in `AUDIT_FINAL_*.md`, with evidence for each.
- [ ] Every perf budget is met and measured.
- [ ] No fake legal, product, review, shipping or licence data anywhere.
- [ ] `/admin/launch` shows exactly what's left for the owner, and the checkout opens automatically once it's all green.
- [ ] `PROJECT_STATUS.md` is updated, short, current.
- [ ] Final message: PR link, audit file, owner checklist, and the decisions only the owner can make.

Start with Phase 1 now. At the end of each phase, report in 5 lines or fewer: what changed, the check results, and what's next.
