-- AI assistant: the owner can chat with Goldie in the admin area (audience 'owner'), about the shop's own numbers.
-- Only widens three checks; no data is changed.
--
-- Rollback (manual, if ever needed): delete the rows with audience = 'owner', then put the three checks back to
--   check (audience in ('shopper', 'renter')).

alter table public.agent_conversations drop constraint if exists agent_conversations_audience_check;
alter table public.agent_conversations add constraint agent_conversations_audience_check check (audience in ('shopper', 'renter', 'owner'));

alter table public.agent_gaps drop constraint if exists agent_gaps_audience_check;
alter table public.agent_gaps add constraint agent_gaps_audience_check check (audience in ('shopper', 'renter', 'owner'));

alter table public.agent_memories drop constraint if exists agent_memories_audience_check;
alter table public.agent_memories add constraint agent_memories_audience_check check (audience in ('shopper', 'renter', 'owner'));
