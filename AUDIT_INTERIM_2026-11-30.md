# Interim audit: launch/fix-all (2026-11-30), not the final audit

Phases 1–4 are complete and verified, with GitHub CI green on 1801d9c. Phase 5 code is written and committed, but the full integration and e2e suites have not been re-run on it. Phase 6 has started. Phases 7–12 have not started. Scores below are only for what changed; the final 33-row re-audit is still to do.

| Area | Before | Now | Evidence |
|---|---|---|---|
| Testing / CI | 5 | 7 | CI green on push (checks + e2e); new unit tests (legal, licences, pet categories), integration tests (launch readiness, signups), e2e tests (legal, admin launch, notify, perf) |
| Maintainability | 5 | 7 | Repo root clean (`assets-src/`, `docs/history/`), short PROJECT_STATUS |
| Trust (code side) | 3 | 7 | Fake VAT/REA hidden on public pages; gate checks P.IVA, REA, postcode + city; /about and /contact show verified data only |
| Branding | 5 | 7 | Pet categories from one config; "pet store" copy; hero image still shows the old supermarket sign (owner) |
| UX | 6 | 7 | Ordering notice + notify-me; delivery time from settings; photo zoom |
| Performance | 6 | ? | 3D preload removed, Xmas PNG → WebP; budgets **not measured yet** |
| Security | 6 | 7 | Multiplayer off by default (tested), signups table RLS-locked (db test); CSP, route audit and secret scan not done |

Not verified: perf budgets, FPS, the full e2e run after Phase 5/6, `npm audit`, the secret scan, the production deploy.

## Owner checklist (in order)
1. Admin → Settings: real legal name, full address with postcode and city, P.IVA, REA (30 min, have your accountant check them).
2. Admin → Website text: complete and publish Terms, Privacy, Returns and Legal notice (1 h + legal review).
3. Admin → Shipping prices: zones for IT/EU/US, priced in EUR/USD, with delivery days (1 h).
4. Stripe: a test order on a preview, then one live order and refund it (1 h).
5. Move the Household product to a pet category, then turn Household off. Add 20–40 real pet products (docs/ADDING_PRODUCTS.md).
6. Vercel env: NEXT_PUBLIC_PLAUSIBLE_DOMAIN, OPS_ALERT_WEBHOOK_URL, ADMIN_REQUIRE_MFA=all (after every admin enrols) (15 min).
7. Set up an uptime monitor on /api/health (5 min). Make the GitHub repo private (1 min).
8. Licences: record them in ASSET_INVENTORY.md (supermarket, trolley, Xmas models, store music). Christmas music stays off until then.
9. Re-capture the hero still (src/assets/hero/store-first-view.webp) once pet products are on the shelves.
10. Merge the PR, run migrations 20261208000001 and 20261209000001, deploy, then check /admin/launch is all green.
