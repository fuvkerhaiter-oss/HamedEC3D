-- "Notify me when ordering opens" sign-ups (product pages and cart, while checkout is closed).
-- Explicit consent is stored with its exact wording and time. Double opt-in: confirmed_at stays null until the person
-- clicks the confirmation email (only when an email provider is configured). The launch email is sent ONLY after the
-- owner clicks "Send launch email" in /admin/launch, only to confirmed, still-subscribed addresses, once (notified_at).
-- Tokens are stored as SHA-256 hashes. Server-only table: RLS on, no policies, no grants to anon/authenticated.

create table if not exists public.launch_signups (
  id uuid primary key default gen_random_uuid(),
  email text not null check (char_length(email) between 3 and 254 and email = lower(email) and email like '%_@_%.__%'),
  market text not null default 'EU' check (market in ('EU', 'US')),
  product_id uuid references public.products(id) on delete set null,
  source text not null default 'product' check (source in ('product', 'cart', 'other')),
  consent_text text not null check (char_length(consent_text) between 10 and 500),
  consent_at timestamptz not null default now(),
  confirm_token_hash text unique check (confirm_token_hash is null or char_length(confirm_token_hash) = 64),
  confirm_sent_at timestamptz,
  confirmed_at timestamptz,
  unsubscribe_token_hash text not null unique check (char_length(unsubscribe_token_hash) = 64),
  unsubscribed_at timestamptz,
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists launch_signups_email_key on public.launch_signups (email);
create index if not exists launch_signups_pending_idx on public.launch_signups (created_at)
  where confirmed_at is not null and unsubscribed_at is null and notified_at is null;

drop trigger if exists t_launch_signups_updated on public.launch_signups;
create trigger t_launch_signups_updated before update on public.launch_signups for each row execute function public.set_updated_at();

alter table public.launch_signups enable row level security;
revoke all on public.launch_signups from anon, authenticated;
