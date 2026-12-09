-- Mesudarim 2027 – Seed Data (Season 2027, Benchmarks, Core Instruments & Market Universe)

-- 1. Season 2027 (lock at 22:00 Israel time: UTC+2 in Dec, UTC+3 in Jun)
insert into public.seasons (
  year,
  max_stocks,
  max_weight,
  total_weight,
  h1_lock_at,
  h1_entry_date,
  h2_open_at,
  h2_lock_at,
  h2_entry_date,
  is_active
)
values (
  2027,
  10,
  20.00,
  100.00,
  '2026-12-31 22:00:00+02',
  '2026-12-31',
  '2027-06-15 00:00:00+03',
  '2027-06-30 22:00:00+03',
  '2027-06-30',
  true
)
on conflict (year) do nothing;

-- 2. Core Instruments (Benchmarks, FX, Risk-free, Market Indices, 11 Sectors, Factor ETFs)
insert into public.instruments (symbol, name, exchange, currency, asset_type, sector, country) values
  -- Benchmarks & FX / Risk-free
  ('SPY',       'SPDR S&P 500 ETF',               'NYSEARCA', 'USD', 'etf',   'Broad Market', 'US'),
  ('QQQ',       'Invesco QQQ Trust',              'NASDAQ',   'USD', 'etf',   'Broad Market', 'US'),
  ('^TA125.TA', 'TA-125 Index',                   'TLV',      'ILS', 'index', 'Broad Market', 'IL'),
  ('USDILS=X',  'USD/ILS Exchange Rate',          'FX',       'ILS', 'fx',    null,           'IL'),
  ('^IRX',      '13-Week Treasury Bill',          'CBOE',     'USD', 'index', null,           'US'),

  -- Market Universe – Indices, Rates, Commodities, Crypto
  ('^GSPC',     'S&P 500',                        'SNP',      'USD', 'index', null, 'US'),
  ('^IXIC',     'Nasdaq Composite',               'NIM',      'USD', 'index', null, 'US'),
  ('^RUT',      'Russell 2000',                   'WCB',      'USD', 'index', null, 'US'),
  ('^TA35.TA',  'TA-35 Index',                    'TLV',      'ILS', 'index', null, 'IL'),
  ('^VIX',      'CBOE Volatility Index',          'CBOE',     'USD', 'index', null, 'US'),
  ('^TNX',      'US 10-Year Treasury Yield',      'CBOE',     'USD', 'index', null, 'US'),
  ('BTC-USD',   'Bitcoin USD',                    'CCC',      'USD', 'crypto', null, 'Global'),
  ('GC=F',      'Gold Futures',                   'CMX',      'USD', 'index', null, 'Global'),
  ('CL=F',      'Crude Oil Futures',              'NYM',      'USD', 'index', null, 'Global'),

  -- 11 GICS Sector SPDR ETFs
  ('XLK', 'Technology Select Sector SPDR',        'NYSEARCA', 'USD', 'etf', 'Technology',             'US'),
  ('XLF', 'Financial Select Sector SPDR',         'NYSEARCA', 'USD', 'etf', 'Financial Services',     'US'),
  ('XLV', 'Health Care Select Sector SPDR',       'NYSEARCA', 'USD', 'etf', 'Healthcare',             'US'),
  ('XLY', 'Consumer Discretionary SPDR',          'NYSEARCA', 'USD', 'etf', 'Consumer Cyclical',      'US'),
  ('XLP', 'Consumer Staples SPDR',                'NYSEARCA', 'USD', 'etf', 'Consumer Defensive',     'US'),
  ('XLE', 'Energy Select Sector SPDR',            'NYSEARCA', 'USD', 'etf', 'Energy',                 'US'),
  ('XLI', 'Industrial Select Sector SPDR',        'NYSEARCA', 'USD', 'etf', 'Industrials',            'US'),
  ('XLC', 'Communication Services SPDR',          'NYSEARCA', 'USD', 'etf', 'Communication Services', 'US'),
  ('XLB', 'Materials Select Sector SPDR',         'NYSEARCA', 'USD', 'etf', 'Basic Materials',        'US'),
  ('XLRE','Real Estate Select Sector SPDR',       'NYSEARCA', 'USD', 'etf', 'Real Estate',            'US'),
  ('XLU', 'Utilities Select Sector SPDR',         'NYSEARCA', 'USD', 'etf', 'Utilities',              'US'),

  -- Factor ETFs (PRD §7)
  ('IWM',  'iShares Russell 2000 ETF',            'NYSEARCA', 'USD', 'etf', 'Factor', 'US'),
  ('IVE',  'iShares S&P 500 Value ETF',           'NYSEARCA', 'USD', 'etf', 'Factor', 'US'),
  ('IVW',  'iShares S&P 500 Growth ETF',          'NYSEARCA', 'USD', 'etf', 'Factor', 'US'),
  ('MTUM', 'iShares MSCI USA Momentum Factor',    'NYSEARCA', 'USD', 'etf', 'Factor', 'US'),
  ('QUAL', 'iShares MSCI USA Quality Factor',     'NYSEARCA', 'USD', 'etf', 'Factor', 'US'),
  ('USMV', 'iShares MSCI USA Min Vol Factor',     'NYSEARCA', 'USD', 'etf', 'Factor', 'US')
on conflict (symbol) do nothing;

-- 3. Market Universe mapping
insert into public.market_universe (symbol, group_name, hebrew_name, display_order) values
  ('^GSPC',     'indices', 'S&P 500',          1),
  ('^IXIC',     'indices', 'נאסד"ק',            2),
  ('^RUT',      'indices', 'ראסל 2000',        3),
  ('^TA35.TA',  'indices', 'ת"א 35',           4),
  ('^TA125.TA', 'indices', 'ת"א 125',          5),
  ('^VIX',      'indices', 'VIX',              6),
  ('USDILS=X',  'indices', 'דולר-שקל',         7),
  ('^TNX',      'indices', 'אג"ח ארה"ב 10Y',   8),
  ('BTC-USD',   'indices', 'ביטקוין',          9),
  ('GC=F',      'indices', 'זהב',             10),
  ('CL=F',      'indices', 'נפט',             11),

  ('XLK',  'sectors', 'טכנולוגיה',            1),
  ('XLF',  'sectors', 'פיננסים',              2),
  ('XLV',  'sectors', 'בריאות',               3),
  ('XLY',  'sectors', 'צריכה מחזורית',        4),
  ('XLP',  'sectors', 'צריכה בסיסית',         5),
  ('XLE',  'sectors', 'אנרגיה',               6),
  ('XLI',  'sectors', 'תעשייה',               7),
  ('XLC',  'sectors', 'תקשורת',               8),
  ('XLB',  'sectors', 'חומרי גלם',            9),
  ('XLRE', 'sectors', 'נדל"ן',               10),
  ('XLU',  'sectors', 'תשתיות',              11),

  ('SPY',  'factors', 'שוק (SPY)',            1),
  ('IWM',  'factors', 'גודל (IWM)',           2),
  ('IVE',  'factors', 'ערך (IVE)',            3),
  ('IVW',  'factors', 'צמיחה (IVW)',          4),
  ('MTUM', 'factors', 'מומנטום (MTUM)',       5),
  ('QUAL', 'factors', 'איכות (QUAL)',         6),
  ('USMV', 'factors', 'תנודתיות נמוכה (USMV)', 7)
on conflict (symbol) do nothing;

-- 4. Benchmark & Bot Participants for 2027
do $$
declare
  v_season_id uuid;
  v_spy_id uuid;
  v_qqq_id uuid;
  v_ta_id uuid;
  v_po_id uuid;
begin
  select id into v_season_id from public.seasons where year = 2027;

  insert into public.participants (season_id, name, kind)
  values
    (v_season_id, 'SPY',    'benchmark'),
    (v_season_id, 'QQQ',    'benchmark'),
    (v_season_id, 'TA-125', 'benchmark'),
    (v_season_id, 'Claude', 'bot')
  on conflict (season_id, name) do nothing;

  select id into v_spy_id from public.participants where season_id = v_season_id and name = 'SPY';
  select id into v_qqq_id from public.participants where season_id = v_season_id and name = 'QQQ';
  select id into v_ta_id  from public.participants where season_id = v_season_id and name = 'TA-125';

  -- Benchmark H1 portfolios (100% single instrument)
  insert into public.portfolios (participant_id, half, status, submitted_at)
  values (v_spy_id, 1, 'submitted', now())
  on conflict (participant_id, half) do nothing;
  select id into v_po_id from public.portfolios where participant_id = v_spy_id and half = 1;
  insert into public.holdings (portfolio_id, symbol, weight) values (v_po_id, 'SPY', 100.00)
  on conflict (portfolio_id, symbol) do nothing;

  insert into public.portfolios (participant_id, half, status, submitted_at)
  values (v_qqq_id, 1, 'submitted', now())
  on conflict (participant_id, half) do nothing;
  select id into v_po_id from public.portfolios where participant_id = v_qqq_id and half = 1;
  insert into public.holdings (portfolio_id, symbol, weight) values (v_po_id, 'QQQ', 100.00)
  on conflict (portfolio_id, symbol) do nothing;

  insert into public.portfolios (participant_id, half, status, submitted_at)
  values (v_ta_id, 1, 'submitted', now())
  on conflict (participant_id, half) do nothing;
  select id into v_po_id from public.portfolios where participant_id = v_ta_id and half = 1;
  insert into public.holdings (portfolio_id, symbol, weight) values (v_po_id, '^TA125.TA', 100.00)
  on conflict (portfolio_id, symbol) do nothing;
end $$;
