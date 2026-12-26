-- Checkout for shop renters: shoppers buy a renter's products on this site and pay on the renter's OWN Stripe account
-- (Stripe Connect, direct charges). The renter is the seller; the money never passes through this platform.
-- Off for everyone until the super admin switches it on (store_settings key "tenants.checkout").
--   tenant_checkout          the renter's Stripe account, seller details, delivery and returns (one row per renter)
--   tenant_product_options   sizes/colours of a product, each with its own price and private supplier cost
--   tenant_orders + items    orders with a snapshot of what was bought, from whom and at which price
--   tenant_order_events      what happened to an order, and who did it (append-only)
-- Amounts are integer minor units. Additive only: five new tables, no existing data is modified.
--
-- Rollback (manual, if ever needed): drop table if exists public.tenant_order_events, public.tenant_order_items,
--   public.tenant_orders, public.tenant_product_options, public.tenant_checkout;

create table public.tenant_checkout (
  tenant_id uuid primary key references public.tenant_accounts(id) on delete cascade,
  stripe_account_id text unique check (stripe_account_id is null or char_length(stripe_account_id) between 5 and 100),
  -- Accounts made in Stripe's test mode don't exist in live mode.
  stripe_test boolean not null default true,
  charges_enabled boolean not null default false,
  details_submitted boolean not null default false,
  -- The renter's own switch.
  enabled boolean not null default false,
  currency text not null default 'EUR' check (currency in ('EUR', 'USD')),
  legal_name text check (legal_name is null or char_length(legal_name) between 2 and 120),
  address text check (address is null or char_length(address) between 10 and 300),
  country text check (country is null or country ~ '^[A-Z]{2}$'),
  registration text check (registration is null or char_length(registration) between 3 and 60),
  vat_id text check (vat_id is null or char_length(vat_id) <= 30),
  support_email text check (support_email is null or char_length(support_email) <= 254),
  ship_countries text[] not null default '{}',
  ship_price int not null default 0 check (ship_price between 0 and 1000000),
  ship_free_from int check (ship_free_from is null or ship_free_from between 1 and 100000000),
  ship_days_min int check (ship_days_min is null or ship_days_min between 1 and 90),
  ship_days_max int check (ship_days_max is null or ship_days_max between ship_days_min and 90),
  returns_policy text check (returns_policy is null or char_length(returns_policy) between 20 and 2000),
  -- When the renter confirmed that they are the seller and that prices include every tax and duty.
  accepted_terms_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tenant_product_options (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.tenant_products(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 80),
  price int not null check (price between 1 and 100000000),
  supplier_cost int check (supplier_cost is null or supplier_cost between 0 and 100000000),
  available boolean not null default true,
  sort int not null default 0,
  unique (product_id, label)
);

create table public.tenant_orders (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 1001) unique,
  tenant_id uuid not null references public.tenant_accounts(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending', 'paid', 'ordered', 'shipped', 'delivered', 'cancelled', 'refunded')),
  currency text not null check (currency in ('EUR', 'USD')),
  items_total int not null check (items_total > 0),
  shipping_total int not null check (shipping_total >= 0),
  total int not null check (total = items_total + shipping_total),
  refunded_total int not null default 0 check (refunded_total between 0 and total),
  country text not null check (country ~ '^[A-Z]{2}$'),
  -- Filled from Stripe once the payment is confirmed; nothing about the shopper is stored before that.
  customer_email text, customer_name text, customer_phone text,
  ship_to jsonb,
  provider text not null,
  is_test boolean not null,
  account_id text not null,
  session_id text unique,
  payment_id text,
  -- Seller details and delivery promise as shown when the order was placed.
  seller jsonb not null,
  supplier_ref text check (supplier_ref is null or char_length(supplier_ref) <= 120),
  carrier text check (carrier is null or char_length(carrier) <= 60),
  tracking_number text check (tracking_number is null or char_length(tracking_number) <= 80),
  tracking_url text check (tracking_url is null or (char_length(tracking_url) <= 600 and tracking_url ~ '^https?://')),
  -- Needs a human: the reason, shown to the renter and the super admin.
  review text,
  created_at timestamptz not null default now(),
  paid_at timestamptz, ordered_at timestamptz, shipped_at timestamptz, delivered_at timestamptz, closed_at timestamptz,
  updated_at timestamptz not null default now(),
  check (status in ('pending', 'cancelled') or (paid_at is not null and payment_id is not null))
);
create index tenant_orders_tenant on public.tenant_orders (tenant_id, created_at desc);
create unique index tenant_orders_payment on public.tenant_orders (provider, payment_id) where payment_id is not null;

create table public.tenant_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.tenant_orders(id) on delete cascade,
  product_id uuid references public.tenant_products(id) on delete set null,
  title text not null,
  option_label text,
  quantity int not null check (quantity between 1 and 20),
  unit_price int not null check (unit_price > 0),
  image_bucket text, image_path text,
  -- Private to the renter.
  supplier_url text, supplier_cost int, supplier_note text,
  sort int not null default 0
);
create index tenant_order_items_order on public.tenant_order_items (order_id, sort);

create table public.tenant_order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.tenant_orders(id) on delete cascade,
  at timestamptz not null default now(),
  actor text not null check (actor in ('shopper', 'renter', 'payment', 'admin', 'system')),
  kind text not null check (char_length(kind) <= 40),
  note text check (note is null or char_length(note) <= 500)
);
create index tenant_order_events_order on public.tenant_order_events (order_id, id);

-- Server-only (the app talks to Postgres directly); no public access through the Supabase API.
alter table public.tenant_checkout enable row level security;
alter table public.tenant_product_options enable row level security;
alter table public.tenant_orders enable row level security;
alter table public.tenant_order_items enable row level security;
alter table public.tenant_order_events enable row level security;
revoke all on public.tenant_checkout, public.tenant_product_options, public.tenant_orders, public.tenant_order_items, public.tenant_order_events from anon, authenticated;
