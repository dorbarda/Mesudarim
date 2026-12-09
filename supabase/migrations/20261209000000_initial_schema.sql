-- Mesudarim 2027 – Initial Database Schema & Row Level Security
-- Source of truth: docs/schema.md, docs/PRD.md, docs/DECISIONS.md

create extension if not exists "pgcrypto";

-- =============================================================================
-- 1. TABLES
-- =============================================================================

create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  year integer not null unique,
  max_stocks integer not null default 10 check (max_stocks > 0),
  max_weight numeric(5,2) not null default 20.00 check (max_weight > 0 and max_weight <= 100),
  total_weight numeric(5,2) not null default 100.00 check (total_weight > 0),
  h1_lock_at timestamptz not null,
  h1_entry_date date not null,
  h2_open_at timestamptz not null,
  h2_lock_at timestamptz not null,
  h2_entry_date date not null,
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text not null,
  avatar_url text,
  is_admin boolean not null default false,
  is_approved boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.participants (
  id uuid primary key default gen_random_uuid(),
  season_id uuid not null references public.seasons(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  name text not null,
  kind text not null check (kind in ('human', 'benchmark', 'bot')),
  created_at timestamptz not null default now(),
  unique (season_id, name)
);

create unique index participants_season_user_unique
  on public.participants (season_id, user_id)
  where user_id is not null;

create table public.portfolios (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references public.participants(id) on delete cascade,
  half smallint not null check (half in (1, 2)),
  status text not null default 'draft' check (status in ('draft', 'submitted', 'locked')),
  submitted_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (participant_id, half)
);

create table public.instruments (
  symbol text primary key,
  name text not null,
  exchange text,
  currency text not null default 'USD',
  asset_type text not null default 'equity'
    check (asset_type in ('equity', 'etf', 'crypto', 'index', 'fx')),
  sector text,
  industry text,
  country text,
  market_cap numeric,
  updated_at timestamptz not null default now()
);

create table public.holdings (
  id uuid primary key default gen_random_uuid(),
  portfolio_id uuid not null references public.portfolios(id) on delete cascade,
  symbol text not null references public.instruments(symbol) on delete restrict,
  weight numeric(5,2) not null check (weight > 0 and weight <= 100),
  created_at timestamptz not null default now(),
  unique (portfolio_id, symbol)
);

create index holdings_portfolio_idx on public.holdings (portfolio_id);
create index holdings_symbol_idx on public.holdings (symbol);

create table public.prices (
  symbol text not null references public.instruments(symbol) on delete cascade,
  price_date date not null,
  close numeric not null check (close > 0),
  adj_close numeric not null check (adj_close > 0),
  manual_price numeric check (manual_price is null or manual_price > 0),
  source text not null default 'yahoo' check (source in ('yahoo', 'sheets', 'manual')),
  updated_at timestamptz not null default now(),
  primary key (symbol, price_date)
);

create index prices_date_idx on public.prices (price_date);

create table public.entry_prices (
  season_id uuid not null references public.seasons(id) on delete cascade,
  half smallint not null check (half in (1, 2)),
  symbol text not null references public.instruments(symbol) on delete restrict,
  display_close numeric not null check (display_close > 0),
  price_date date not null,
  locked_at timestamptz not null default now(),
  primary key (season_id, half, symbol)
);

create table public.delistings (
  symbol text primary key references public.instruments(symbol) on delete cascade,
  freeze_date date not null,
  last_price numeric not null check (last_price > 0),
  reason text,
  created_at timestamptz not null default now()
);

create table public.daily_snapshots (
  participant_id uuid not null references public.participants(id) on delete cascade,
  snapshot_date date not null,
  h1_return numeric,
  h2_return numeric,
  total_return numeric not null,
  ils_return numeric,
  daily_change numeric,
  rank integer,
  primary key (participant_id, snapshot_date)
);

create index daily_snapshots_date_idx on public.daily_snapshots (snapshot_date);

create table public.analytics_cache (
  participant_id uuid not null references public.participants(id) on delete cascade,
  half smallint not null check (half in (1, 2)),
  mode text not null check (mode in ('expected', 'realized')),
  computed_at timestamptz not null default now(),
  metrics jsonb not null,
  primary key (participant_id, half, mode)
);

create table public.market_universe (
  symbol text primary key references public.instruments(symbol) on delete cascade,
  group_name text not null check (group_name in ('indices', 'sectors', 'factors')),
  hebrew_name text not null,
  display_order integer not null default 0
);

create table public.quote_cache (
  symbol text primary key references public.instruments(symbol) on delete cascade,
  price numeric not null,
  daily_change numeric,
  ytd_change numeric,
  currency text,
  fetched_at timestamptz not null default now()
);

-- =============================================================================
-- 2. HELPER FUNCTIONS & TRIGGERS
-- =============================================================================

-- Automatically create a profile row when a user signs in via Supabase Auth (Google)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      split_part(coalesce(new.email, 'משתתף'), '@', 1)
    ),
    coalesce(
      new.raw_user_meta_data ->> 'avatar_url',
      new.raw_user_meta_data ->> 'picture'
    )
  )
  on conflict (id) do update
    set email = excluded.email,
        avatar_url = coalesce(excluded.avatar_url, public.profiles.avatar_url),
        updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Role helpers
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and is_admin = true
  );
$$;

create or replace function public.is_approved()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and (is_approved = true or is_admin = true)
  );
$$;

create or replace function public.is_half_locked(p_season_id uuid, p_half smallint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.seasons s
    where s.id = p_season_id
      and now() >= case when p_half = 1 then s.h1_lock_at else s.h2_lock_at end
  );
$$;

-- A user can see a portfolio's holdings if:
--   1. They are admin, OR
--   2. They are approved and own this portfolio, OR
--   3. They are approved and the half is already locked (or it's a benchmark).
create or replace function public.can_view_holdings(p_portfolio_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.is_admin()
    or (
      public.is_approved()
      and exists (
        select 1
        from public.portfolios po
        join public.participants pa on pa.id = po.participant_id
        where po.id = p_portfolio_id
          and (
            pa.user_id = auth.uid()
            or pa.kind = 'benchmark'
            or public.is_half_locked(pa.season_id, po.half)
          )
      )
    );
$$;

-- A user can edit a portfolio & its holdings if:
--   1. They are admin, OR
--   2. They are approved, own the portfolio, status <> 'locked', and now() < lock_at.
create or replace function public.can_edit_portfolio(p_portfolio_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.is_admin()
    or (
      public.is_approved()
      and exists (
        select 1
        from public.portfolios po
        join public.participants pa on pa.id = po.participant_id
        where po.id = p_portfolio_id
          and pa.user_id = auth.uid()
          and po.status <> 'locked'
          and not public.is_half_locked(pa.season_id, po.half)
      )
    );
$$;

-- DB-level enforcement of portfolio competition rules upon submission (PRD §4 & §11)
create or replace function public.enforce_portfolio_rules_on_submit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
  v_max_stocks integer;
  v_max_weight numeric(5,2);
  v_total_weight numeric(5,2);
  v_count integer;
  v_sum numeric;
  v_max_holding numeric;
  v_min_holding numeric;
begin
  if new.status = 'submitted' then
    select pa.kind, s.max_stocks, s.max_weight, s.total_weight
      into v_kind, v_max_stocks, v_max_weight, v_total_weight
    from public.participants pa
    join public.seasons s on s.id = pa.season_id
    where pa.id = new.participant_id;

    -- Rules 1-3 apply to human participants (PRD §4.9)
    if v_kind = 'human' then
      select count(*), coalesce(sum(weight), 0), coalesce(max(weight), 0), coalesce(min(weight), 0)
        into v_count, v_sum, v_max_holding, v_min_holding
      from public.holdings
      where portfolio_id = new.id;

      if v_count = 0 or v_count > v_max_stocks then
        raise exception 'Portfolio must contain between 1 and % stocks (found %)', v_max_stocks, v_count;
      end if;

      if v_min_holding <= 0 then
        raise exception 'All holding weights must be greater than 0';
      end if;

      if v_max_holding > v_max_weight then
        raise exception 'Holding weight % exceeds maximum %', v_max_holding, v_max_weight;
      end if;

      if abs(v_sum - v_total_weight) > 0.001 then
        raise exception 'Holding weights must sum to % (found %)', v_total_weight, v_sum;
      end if;
    end if;

    if new.submitted_at is null then
      new.submitted_at := now();
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_enforce_portfolio_rules on public.portfolios;
create trigger trg_enforce_portfolio_rules
  before insert or update on public.portfolios
  for each row execute function public.enforce_portfolio_rules_on_submit();

-- Prevent non-admin users from escalating their own privileges in profiles
create or replace function public.protect_profile_admin_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() and current_user <> 'postgres' and current_user <> 'service_role' then
    new.is_admin := old.is_admin;
    new.is_approved := old.is_approved;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_admin_fields on public.profiles;
create trigger trg_protect_profile_admin_fields
  before update on public.profiles
  for each row execute function public.protect_profile_admin_fields();

-- =============================================================================
-- 3. ROW LEVEL SECURITY (RLS)
-- =============================================================================

alter table public.seasons enable row level security;
alter table public.profiles enable row level security;
alter table public.participants enable row level security;
alter table public.portfolios enable row level security;
alter table public.instruments enable row level security;
alter table public.holdings enable row level security;
alter table public.prices enable row level security;
alter table public.entry_prices enable row level security;
alter table public.delistings enable row level security;
alter table public.daily_snapshots enable row level security;
alter table public.analytics_cache enable row level security;
alter table public.market_universe enable row level security;
alter table public.quote_cache enable row level security;

-- seasons
create policy "seasons_select_approved"
  on public.seasons for select
  using (public.is_approved());

create policy "seasons_admin_all"
  on public.seasons for all
  using (public.is_admin())
  with check (public.is_admin());

-- profiles
create policy "profiles_select_self_or_approved"
  on public.profiles for select
  using (id = auth.uid() or public.is_approved());

create policy "profiles_update_self"
  on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());

create policy "profiles_admin_all"
  on public.profiles for all
  using (public.is_admin())
  with check (public.is_admin());

-- participants
create policy "participants_select_approved"
  on public.participants for select
  using (public.is_approved());

create policy "participants_admin_all"
  on public.participants for all
  using (public.is_admin())
  with check (public.is_admin());

-- portfolios (status/submitted_at is visible to approved users so everyone sees who submitted;
-- holdings themselves remain hidden until lock via holdings RLS)
create policy "portfolios_select_approved"
  on public.portfolios for select
  using (public.is_approved());

create policy "portfolios_insert_own_or_admin"
  on public.portfolios for insert
  with check (
    public.is_admin()
    or (
      public.is_approved()
      and status in ('draft', 'submitted')
      and exists (
        select 1 from public.participants pa
        where pa.id = participant_id
          and pa.user_id = auth.uid()
          and not public.is_half_locked(pa.season_id, half)
      )
    )
  );

create policy "portfolios_update_own_or_admin"
  on public.portfolios for update
  using (public.can_edit_portfolio(id))
  with check (
    public.is_admin()
    or (
      public.can_edit_portfolio(id)
      and status in ('draft', 'submitted')
    )
  );

create policy "portfolios_delete_admin"
  on public.portfolios for delete
  using (public.is_admin());

-- holdings (STRICTLY hidden from other users until lock)
create policy "holdings_select_visible"
  on public.holdings for select
  using (public.can_view_holdings(portfolio_id));

create policy "holdings_insert_editable"
  on public.holdings for insert
  with check (public.can_edit_portfolio(portfolio_id));

create policy "holdings_update_editable"
  on public.holdings for update
  using (public.can_edit_portfolio(portfolio_id))
  with check (public.can_edit_portfolio(portfolio_id));

create policy "holdings_delete_editable"
  on public.holdings for delete
  using (public.can_edit_portfolio(portfolio_id));

-- instruments (readable by approved users; authenticated users may upsert searched instruments via server)
create policy "instruments_select_approved"
  on public.instruments for select
  using (public.is_approved());

create policy "instruments_admin_all"
  on public.instruments for all
  using (public.is_admin())
  with check (public.is_admin());

-- prices, entry_prices, delistings, daily_snapshots, analytics_cache, market_universe, quote_cache
-- Read: approved users. Write: admin or service_role (server cron).
create policy "prices_select_approved"
  on public.prices for select using (public.is_approved());
create policy "prices_admin_all"
  on public.prices for all using (public.is_admin()) with check (public.is_admin());

create policy "entry_prices_select_approved"
  on public.entry_prices for select using (public.is_approved());
create policy "entry_prices_admin_all"
  on public.entry_prices for all using (public.is_admin()) with check (public.is_admin());

create policy "delistings_select_approved"
  on public.delistings for select using (public.is_approved());
create policy "delistings_admin_all"
  on public.delistings for all using (public.is_admin()) with check (public.is_admin());

create policy "daily_snapshots_select_approved"
  on public.daily_snapshots for select using (public.is_approved());
create policy "daily_snapshots_admin_all"
  on public.daily_snapshots for all using (public.is_admin()) with check (public.is_admin());

create policy "analytics_cache_select_approved"
  on public.analytics_cache for select using (public.is_approved());
create policy "analytics_cache_admin_all"
  on public.analytics_cache for all using (public.is_admin()) with check (public.is_admin());

create policy "market_universe_select_approved"
  on public.market_universe for select using (public.is_approved());
create policy "market_universe_admin_all"
  on public.market_universe for all using (public.is_admin()) with check (public.is_admin());

create policy "quote_cache_select_approved"
  on public.quote_cache for select using (public.is_approved());
create policy "quote_cache_admin_all"
  on public.quote_cache for all using (public.is_admin()) with check (public.is_admin());
