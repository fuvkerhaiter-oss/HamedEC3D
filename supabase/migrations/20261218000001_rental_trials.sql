-- 7-day free trials for shop rentals, then automatic payments (lib/rentals/trials.ts).
-- The card is checked with a temporary authorisation (hold_amount) that is released at once; the rent is then a
-- Stripe subscription whose first payment is taken when the trial ends. One-off rentals keep working as before:
-- every new column is null/false for them. Additive only, no existing data is modified.
--
-- Rollback (manual, if ever needed; first cancel the subscriptions in Stripe):
--   drop table if exists public.shop_lease_payments;
--   alter table public.shop_leases drop column hold_amount, drop column hold_payment_id, drop column trial_ends_at,
--     drop column renews_at, drop column cancel_at_period_end, drop column provider_customer_id, drop column provider_subscription_id;

alter table public.shop_leases
  add column hold_amount int check (hold_amount is null or hold_amount > 0),     -- card check, never captured
  add column hold_payment_id text,
  add column trial_ends_at timestamptz,
  add column renews_at timestamptz,                                              -- next automatic payment
  add column cancel_at_period_end boolean not null default false,
  add column provider_customer_id text,
  add column provider_subscription_id text;

create unique index shop_leases_subscription on public.shop_leases (provider, provider_subscription_id) where provider_subscription_id is not null;

-- Every automatic payment (one row per paid invoice). One-off rentals stay on shop_leases.amount.
create table public.shop_lease_payments (
  id uuid primary key default gen_random_uuid(),
  lease_id uuid not null references public.shop_leases(id) on delete cascade,
  provider text not null,
  provider_invoice_id text not null,
  provider_payment_id text,
  amount int not null check (amount > 0),
  currency text not null check (currency in ('EUR', 'USD')),
  period_end timestamptz not null,
  created_at timestamptz not null default now(),
  unique (provider, provider_invoice_id)
);
create index shop_lease_payments_lease on public.shop_lease_payments (lease_id, created_at desc);

-- Server-only, like shop_leases.
alter table public.shop_lease_payments enable row level security;
revoke all on public.shop_lease_payments from anon, authenticated;
