# Project Status

Short, current state only. Full history (2026-11-20 → 29): `docs/history/PROJECT_STATUS_LOG_2026-11-20_to_11-29.md`.
Old audits/reports: `docs/history/`. Current audit: `AUDIT_PRODUCTION_2026-11-29.md`. Launch brief: `docs/LAUNCH_BRIEF_2026-11-30.md`.

## Current task (2026-12-19, uncommitted on `launch/fix-all`)
Landing page, French seller and shop trials. Earlier phases 1–6 of the launch brief are in the commits of this branch.
- **Home page** rebuilt: yellow hero with the corgi art, awning + `SignMaker` hook (type a brand → see it on a shop sign → booking form), live shop count, real 3D film (`public/video`, captured with Christmas/bots/HUD off), colour tiles.
- **Shop trials** (`lib/rentals/trial.ts` rules, `trials.ts` logic, migration `20261218000001_rental_trials.sql`): 7 days free on monthly/yearly, card check by a temporary hold (50 / 250 EUR or USD, released, never captured), then a Stripe subscription. Tenant cancels on the rental page; cron sends the reminder and closes unpaid shops. Verified end to end against Stripe test mode.
- **Legal**: French texts in `lib/legal/texts/fr.ts`, loaded as drafts from Admin → Website text. Open points in `docs/legal/fr/README.md`.
- **Fixes found on the way**: /notify confirm button was always refused (Referrer-Policy), sign glow box in the 3D store, e2e never sends real email.
- Checks: typecheck · lint 0/0 · unit 294 · integration 102 · e2e 36 passed (incl. perf budgets and axe).

## Before going live (owner)
1. The current Stripe account is Italian; the seller (Aymen Bensalem EI) is French. Stripe can't change an account's country: he opens a new French account and invites the team.
2. New account: live keys in Vercel, webhook `/api/webhooks/stripe` with the events in DROPSHIPPING.md, `STRIPE_ALLOW_LIVE=true` after a test run.
3. Kbis activity must cover online retail + renting shop space. SIRET, VAT status, email, phone, mediator for the legal texts.
4. Apply the new migration to production before deploying.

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
