-- Rewards club wardrobe (lib/club/wardrobe.ts, lib/club/looks.ts): what a member's character wears, and the champions'
-- stage in the entrance hall. A member is on the stage only after choosing a name for it (stage_name); taking the name
-- away, leaving the club or deleting the account takes them off. Additive only, no existing data is modified.
--
-- Rollback (manual, if ever needed):
--   drop index if exists public.club_members_stage;
--   alter table public.club_members drop column look, drop column stage_name, drop column stage_since, drop column stage_hidden;

alter table public.club_members
  add column look jsonb not null default '{}' check (jsonb_typeof(look) = 'object' and octet_length(look::text) <= 600),
  -- The name everyone sees in the entrance hall. null = not on the stage.
  add column stage_name text check (char_length(stage_name) between 2 and 20),
  -- When they agreed to be shown.
  add column stage_since timestamptz,
  -- Taken down by the shop (Admin → Rewards club).
  add column stage_hidden boolean not null default false,
  add constraint club_members_stage_agreed check ((stage_name is null) = (stage_since is null));
create index club_members_stage on public.club_members (user_id) where stage_name is not null and not stage_hidden;
