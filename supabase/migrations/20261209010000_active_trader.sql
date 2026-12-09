-- Mesudarim 2027 – Active Daily Trader ("סטף הסוחר היומי") Migration
-- Adds active_bot participant kind, surprise hide toggle, daily_rebalances trade journal, and scoped agent API keys.

-- 1. Extend participants.kind to include 'active_bot' and add is_hidden surprise flag
alter table public.participants
  drop constraint if exists participants_kind_check;

alter table public.participants
  add constraint participants_kind_check
  check (kind in ('human', 'benchmark', 'bot', 'active_bot'));

alter table public.participants
  add column if not exists is_hidden boolean not null default false;

-- Update participants SELECT policy so hidden surprise participants are visible only to admin until revealed
drop policy if exists "participants_select_approved" on public.participants;
create policy "participants_select_approved"
  on public.participants for select
  using (
    public.is_admin()
    or (public.is_approved() and is_hidden = false)
  );

-- 2. Daily rebalances & trade journal table for active_bot participants
create table if not exists public.daily_rebalances (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  effective_date date not null,
  holdings jsonb not null default '[]'::jsonb,
  trades_diff jsonb not null default '[]'::jsonb,
  turnover numeric(6,2) not null default 0,
  note text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (participant_id, effective_date)
);

create index if not exists daily_rebalances_participant_date_idx
  on public.daily_rebalances (participant_id, effective_date desc);

alter table public.daily_rebalances enable row level security;

-- Approved users can read trade journal only after H1 lock AND when participant is not hidden (admins always can)
create policy "daily_rebalances_select_visible"
  on public.daily_rebalances for select
  using (
    public.is_admin()
    or (
      public.is_approved()
      and exists (
        select 1
        from public.participants pa
        where pa.id = daily_rebalances.participant_id
          and pa.is_hidden = false
          and public.is_half_locked(pa.season_id, 1::smallint)
      )
    )
  );

create policy "daily_rebalances_admin_all"
  on public.daily_rebalances for all
  using (public.is_admin())
  with check (public.is_admin());

-- 3. Scoped API keys for external AI trading agents (e.g. Meta Muse -> "סטף הסוחר היומי")
create table if not exists public.agent_api_keys (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  label text not null default 'Muse API Key',
  key_hash text not null unique,
  key_prefix text not null,
  is_active boolean not null default true,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists agent_api_keys_participant_idx
  on public.agent_api_keys (participant_id);

alter table public.agent_api_keys enable row level security;

create policy "agent_api_keys_admin_all"
  on public.agent_api_keys for all
  using (public.is_admin())
  with check (public.is_admin());

-- 4. Seed "סטף הסוחר היומי" for Season 2027 (starts hidden as a surprise until revealed in /admin)
do $$
declare
  v_season_id uuid;
begin
  select id into v_season_id from public.seasons where year = 2027;
  if v_season_id is not null then
    insert into public.participants (season_id, name, kind, is_hidden)
    values (v_season_id, 'סטף הסוחר היומי', 'active_bot', true)
    on conflict (season_id, name) do nothing;
  end if;
end $$;
