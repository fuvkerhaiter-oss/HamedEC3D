-- AI assistant: chats with shoppers and shop renters (src/lib/agent). Off until the super admin switches it on.
--   agent_conversations  one chat, with the exact instructions and tools it started with (they must not change mid-chat)
--   agent_messages       what was said, and what the assistant looked up (append-only; replayed to the model as stored)
--   agent_actions        changes the assistant prepared; nothing happens before the person presses the button
--   agent_gaps           questions it had no answer to, so the owner can teach it
--   agent_memories       short notes a signed-in person's next chats start with (they can see and delete them)
--   agent_usage          spending per day (millionths of a US dollar), for the daily limit
-- Chats are deleted after 30 days (nightly clean-up). Additive only: six new tables, no existing data is modified.
--
-- Rollback (manual, if ever needed): drop table if exists public.agent_actions, public.agent_messages, public.agent_gaps,
--   public.agent_memories, public.agent_usage, public.agent_conversations;

create table public.agent_conversations (
  id uuid primary key default gen_random_uuid(),
  -- sha256 of the secret only the visitor's browser holds.
  secret_hash text not null check (char_length(secret_hash) = 64),
  audience text not null check (audience in ('shopper', 'renter')),
  user_id uuid,
  tenant_id uuid references public.tenant_accounts(id) on delete cascade,
  model text not null,
  system_text text not null,
  tools jsonb not null,
  turns int not null default 0 check (turns >= 0),
  cost_micros bigint not null default 0 check (cost_micros >= 0),
  -- One answer at a time.
  busy_until timestamptz,
  closed boolean not null default false,
  handed_over boolean not null default false,
  rating smallint check (rating in (-1, 1)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index agent_conversations_recent on public.agent_conversations (updated_at desc);

create table public.agent_messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.agent_conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content jsonb not null,
  created_at timestamptz not null default now()
);
create index agent_messages_conversation on public.agent_messages (conversation_id, id);

create table public.agent_actions (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.agent_conversations(id) on delete cascade,
  tool text not null,
  input jsonb not null,
  title text not null,
  status text not null default 'proposed' check (status in ('proposed', 'running', 'done', 'declined', 'failed')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index agent_actions_conversation on public.agent_actions (conversation_id);

create table public.agent_gaps (
  id uuid primary key default gen_random_uuid(),
  audience text not null check (audience in ('shopper', 'renter')),
  question text not null check (char_length(question) between 3 and 300),
  asked int not null default 1,
  resolved boolean not null default false,
  created_at timestamptz not null default now(),
  last_asked_at timestamptz not null default now(),
  unique (audience, question)
);

create table public.agent_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  audience text not null check (audience in ('shopper', 'renter')),
  fact text not null check (char_length(fact) between 5 and 200),
  created_at timestamptz not null default now(),
  unique (user_id, audience, fact)
);

create table public.agent_usage (
  day date primary key,
  answers int not null default 0,
  cost_micros bigint not null default 0 check (cost_micros >= 0)
);

-- Server-only (the app talks to Postgres directly); no public access through the Supabase API.
alter table public.agent_conversations enable row level security;
alter table public.agent_messages enable row level security;
alter table public.agent_actions enable row level security;
alter table public.agent_gaps enable row level security;
alter table public.agent_memories enable row level security;
alter table public.agent_usage enable row level security;
revoke all on public.agent_conversations, public.agent_messages, public.agent_actions, public.agent_gaps, public.agent_memories, public.agent_usage from anon, authenticated;
