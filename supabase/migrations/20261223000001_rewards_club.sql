-- Rewards club: loyalty points, levels, personal vouchers, members-only deals, giveaways and events (lib/club/*).
-- Additive only, no existing data is modified. Rules (points per euro, levels, rewards) live in
-- store_settings 'club.program' (/admin/club); lib/club/program.ts has the defaults.
--
-- Rollback (manual, if ever needed):
--   drop table if exists public.club_entries, public.club_events, public.club_points, public.club_members;
--   delete from public.discounts where audience <> 'public' and not exists (select 1 from public.discount_redemptions r where r.discount_id = discounts.id);
--   alter table public.discounts drop column audience, drop column user_id, drop column min_level, drop column is_listed, drop column headline;

-- ───────────────────────── Codes: who may use them, and which are shown on the site ─────────────────────────
alter table public.discounts
  add column audience text not null default 'public' check (audience in ('public', 'members', 'personal')),
  -- Owner of a personal code. When the account goes, the code stays personal and nobody can use it.
  add column user_id uuid references auth.users(id) on delete set null,
  add column min_level int check (min_level between 1 and 10),
  add column is_listed boolean not null default false,                       -- shown on /club and in the 3D store
  add column headline text not null default '' check (char_length(headline) <= 160);
create index discounts_owner on public.discounts (user_id) where user_id is not null;

-- ───────────────────────── Members and points ─────────────────────────
create table public.club_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  terms_version text not null,                                               -- the club rules they accepted
  joined_at timestamptz not null default now()
);

-- Append-only ledger. Balance = sum of rows whose available_at has passed; level = everything earned, vouchers aside.
create table public.club_points (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.club_members(user_id) on delete cascade,
  points int not null check (points <> 0 and points between -1000000 and 1000000),
  kind text not null check (kind in ('welcome', 'order', 'order_return', 'quest', 'spin', 'reward', 'adjust')),
  ref text not null default '' check (char_length(ref) <= 120),              -- order id, order:refund id, quest, day, code id
  order_id uuid references public.orders(id) on delete set null,
  note text not null default '' check (char_length(note) <= 200),
  available_at timestamptz not null default now(),
  created_by uuid references public.admin_users(id) on delete set null,
  created_at timestamptz not null default now(),
  check ((kind in ('welcome', 'order', 'quest', 'spin') and points > 0) or (kind in ('order_return', 'reward') and points < 0) or kind = 'adjust')
);
create index club_points_user on public.club_points (user_id, created_at desc);
create index club_points_order on public.club_points (order_id) where order_id is not null;
-- Every order, quest and welcome gift counts once, whatever is retried.
create unique index club_points_once on public.club_points (user_id, kind, ref) where kind <> 'adjust';

-- ───────────────────────── Giveaways and events ─────────────────────────
create table public.club_events (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('giveaway', 'event')),
  title text not null check (char_length(title) between 3 and 120),
  summary text not null default '' check (char_length(summary) <= 300),
  prize text not null default '' check (char_length(prize) <= 200),
  rules text not null default '' check (char_length(rules) <= 8000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  winners int check (winners between 1 and 100),                             -- giveaways only
  points_bps int check (points_bps between 10001 and 100000),                -- events: 20000 = double points
  min_level int check (min_level between 1 and 10),
  countries text[] not null default '{}',                                    -- giveaways: people living there may enter
  status text not null default 'draft' check (status in ('draft', 'published', 'cancelled')),
  drawn_at timestamptz,
  created_by uuid references public.admin_users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at),
  check ((kind = 'giveaway') = (winners is not null)),
  check (kind = 'event' or points_bps is null),
  -- A public giveaway always says what can be won and under which rules.
  check (kind <> 'giveaway' or status <> 'published' or (char_length(prize) >= 3 and char_length(rules) >= 100 and cardinality(countries) > 0))
);
create index club_events_window on public.club_events (starts_at, ends_at) where status = 'published';
create trigger t_club_events_updated before update on public.club_events for each row execute function public.set_updated_at();

create table public.club_entries (
  event_id uuid not null references public.club_events(id) on delete cascade,
  user_id uuid not null references public.club_members(user_id) on delete cascade,
  country text not null check (char_length(country) = 2),
  created_at timestamptz not null default now(),
  won_at timestamptz,
  forfeited_at timestamptz,                                                  -- winner didn't answer: their place is drawn again
  primary key (event_id, user_id),
  check (forfeited_at is null or won_at is not null)
);
create index club_entries_user on public.club_entries (user_id);

-- Server-only: RLS on, no policies, no grants to the browser roles.
alter table public.club_members enable row level security;
alter table public.club_points enable row level security;
alter table public.club_events enable row level security;
alter table public.club_entries enable row level security;
revoke all on public.club_members, public.club_points, public.club_events, public.club_entries from anon, authenticated;
