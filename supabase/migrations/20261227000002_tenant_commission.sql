-- Commission on sales in rented shops, and the renters' withdrawals.
-- Each order keeps the rates and amounts that applied when it was placed; a later change never touches it.
--   commission           the platform's share (percent of what the shopper paid)
--   processing           covers the card fees Stripe charges the platform for this payment
--   commission_returned  part of the commission given back after refunds (the card fees are not: Stripe keeps them)
-- tenant_withdrawals: money a renter moved from their Stripe balance to their bank account or debit card.
-- The rates and rules are a setting (store_settings key "tenants.fees"). Amounts are integer minor units.
-- Additive only: columns with defaults and one new table. No existing data is modified.
--
-- Rollback (manual, if ever needed): drop table if exists public.tenant_withdrawals;
--   alter table public.tenant_orders drop column if exists commission_bps, drop column if exists commission, drop column if exists processing, drop column if exists commission_returned, drop column if exists hold_days;
--   alter table public.tenant_checkout drop column if exists payouts_enabled, drop column if exists accepted_fees, drop column if exists accepted_fees_at;

alter table public.tenant_orders
  add column commission_bps int not null default 0 check (commission_bps between 0 and 5000),
  add column commission int not null default 0 check (commission >= 0),
  add column processing int not null default 0 check (processing >= 0),
  add column commission_returned int not null default 0,
  -- Waiting time before this order's money can be withdrawn.
  add column hold_days int not null default 14 check (hold_days between 0 and 60),
  add constraint tenant_orders_fees_fit check ((commission + processing = 0 or commission + processing < total) and commission_returned between 0 and commission);

alter table public.tenant_checkout
  add column payouts_enabled boolean not null default false,
  -- The rates the renter agreed to when they switched checkout on.
  add column accepted_fees jsonb,
  add column accepted_fees_at timestamptz;

create table public.tenant_withdrawals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenant_accounts(id) on delete restrict,
  account_id text not null,
  is_test boolean not null,
  amount int not null check (amount > 0),
  currency text not null check (currency in ('EUR', 'USD')),
  method text not null default 'standard' check (method in ('standard', 'instant')),
  -- "Bank account •••• 1234"
  destination text check (destination is null or char_length(destination) <= 120),
  destination_id text,
  -- requested: we asked Stripe and don't know the answer yet. It counts against the balance until Stripe says no.
  status text not null default 'requested' check (status in ('requested', 'on_the_way', 'paid', 'failed')),
  provider_payout_id text unique,
  arrives_at timestamptz,
  failure text check (failure is null or char_length(failure) <= 300),
  -- Started by the system because Stripe doesn't let money wait longer.
  automatic boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tenant_withdrawals_tenant on public.tenant_withdrawals (tenant_id, created_at desc);

alter table public.tenant_withdrawals enable row level security;
revoke all on public.tenant_withdrawals from anon, authenticated;
