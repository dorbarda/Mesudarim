-- Fix Tel Aviv 35 Yahoo Finance ticker symbol in market_universe:
-- Yahoo Finance serves TA-35 under 'TA35.TA' (not '^TA35.TA').

insert into public.instruments (symbol, name, exchange, currency, asset_type, country)
values ('TA35.TA', 'ת"א 35', 'TLV', 'ILS', 'index', 'IL')
on conflict (symbol) do update
  set name = excluded.name,
      exchange = excluded.exchange,
      currency = excluded.currency,
      asset_type = excluded.asset_type,
      country = excluded.country;

insert into public.market_universe (symbol, group_name, hebrew_name, display_order)
values ('TA35.TA', 'indices', 'ת"א 35', 4)
on conflict (symbol) do update
  set group_name = excluded.group_name,
      hebrew_name = excluded.hebrew_name,
      display_order = excluded.display_order;

delete from public.market_universe where symbol = '^TA35.TA';
delete from public.quote_cache where symbol = '^TA35.TA';
delete from public.prices where symbol = '^TA35.TA';
