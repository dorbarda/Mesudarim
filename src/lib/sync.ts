import "server-only";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { fetchAllPages } from "@/lib/supabase/pagination";
import { fetchHistoricalPrices, fetchQuotes } from "@/lib/prices";
import {
  computeLeaderboard,
  type CompetitionDelisting,
  type CompetitionInstrument,
  type CompetitionParticipantInput,
  type CompetitionPricePoint,
} from "@/lib/competition";
import { isLocked } from "@/lib/rules";
import type { ParticipantKind, PortfolioStatus, SeasonRow } from "@/lib/supabase/types";

export interface SyncSummary {
  ok: boolean;
  symbolsSynced: number;
  priceRowsUpserted: number;
  quotesUpdated: number;
  snapshotsUpserted: number;
  errors: string[];
}

export interface LockSummary {
  ok: boolean;
  half: 1 | 2;
  portfoliosLocked: number;
  carriedOverToH2: number;
  entryPricesCaptured: number;
  error?: string;
}

function daysBefore(isoDate: string, days: number): Date {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d;
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const runners = Array.from(
    { length: Math.min(concurrency, items.length) },
    async () => {
      while (cursor < items.length) {
        const idx = cursor++;
        await worker(items[idx]);
      }
    },
  );
  await Promise.all(runners);
}

/**
 * Nightly sync (Task 2.1):
 * 1. Pulls full price history from entry_date onward (same-fetch adjClose per PRD §5)
 *    for all held symbols + benchmarks + FX + market universe, preserving manual_price overrides.
 * 2. Refreshes quote_cache in one batched call.
 * 3. Computes and upserts today's daily_snapshots for leaderboard & performance chart (unless skipSnapshot is set).
 */
export async function syncPricesAndSnapshots(
  seasonId?: string,
  options?: { skipSnapshot?: boolean },
): Promise<SyncSummary> {
  const supabase = createServiceRoleClient();
  if (!supabase) {
    return {
      ok: false,
      symbolsSynced: 0,
      priceRowsUpserted: 0,
      quotesUpdated: 0,
      snapshotsUpserted: 0,
      errors: ["Missing SUPABASE_SERVICE_ROLE_KEY"],
    };
  }

  const errors: string[] = [];

  // Load active season
  const seasonQuery = seasonId
    ? supabase.from("seasons").select("*").eq("id", seasonId).maybeSingle()
    : supabase
        .from("seasons")
        .select("*")
        .eq("is_active", true)
        .order("year", { ascending: false })
        .limit(1)
        .maybeSingle();

  const { data: seasonData } = await seasonQuery;
  if (!seasonData) {
    return {
      ok: false,
      symbolsSynced: 0,
      priceRowsUpserted: 0,
      quotesUpdated: 0,
      snapshotsUpserted: 0,
      errors: ["No active season found"],
    };
  }
  const season = seasonData as SeasonRow;

  // Gather all symbols to sync: holdings + competition-active daily_rebalances + market_universe + core benchmarks/FX
  const [
    { data: holdingSymbols },
    { data: universeSymbols },
    { data: rebalanceRows },
  ] = await Promise.all([
    supabase.from("holdings").select("symbol"),
    supabase.from("market_universe").select("symbol"),
    supabase
      .from("daily_rebalances")
      .select("participant_id, effective_date, holdings")
      .order("effective_date", { ascending: false }),
  ]);

  const symbolSet = new Set<string>(["SPY", "QQQ", "^TA125.TA", "USDILS=X", "^IRX"]);
  for (const h of holdingSymbols ?? []) symbolSet.add(h.symbol);
  for (const u of universeSymbols ?? []) symbolSet.add(u.symbol);

  // Include all active_bot rebalances on/after h1_entry_date PLUS the single latest pre-season rebalance
  // per participant (so Steph's opening portfolio is synced without syncing obsolete December test tickers)
  const seenPreSeason = new Set<string>();
  for (const r of rebalanceRows ?? []) {
    const isPreSeason = r.effective_date < season.h1_entry_date;
    if (isPreSeason) {
      if (seenPreSeason.has(r.participant_id)) continue;
      seenPreSeason.add(r.participant_id);
    }
    const items = Array.isArray(r.holdings)
      ? (r.holdings as { symbol?: string }[])
      : [];
    for (const item of items) {
      if (item.symbol) symbolSet.add(item.symbol);
    }
  }
  const allSymbols = [...symbolSet];

  // Ensure every symbol exists in instruments
  await supabase.from("instruments").upsert(
    allSymbols.map((sym) => ({
      symbol: sym,
      name: sym,
      currency: sym.endsWith(".TA") ? "ILA" : "USD",
      asset_type: sym.endsWith("-USD") ? "crypto" : sym.startsWith("^") ? "index" : "equity",
    })),
    { onConflict: "symbol", ignoreDuplicates: true },
  );

  // Pull historical prices starting 10 days before H1 entry date (or 30 days ago if earlier)
  const now = new Date();
  const h1Start = daysBefore(season.h1_entry_date, 10);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const fromDate = h1Start < thirtyDaysAgo ? h1Start : thirtyDaysAgo;

  // Preserve any existing manual_price values before upserting refreshed Yahoo history
  const { data: manualRows } = await supabase
    .from("prices")
    .select("symbol, price_date, manual_price")
    .not("manual_price", "is", null);

  const manualMap = new Map<string, number>();
  for (const m of manualRows ?? []) {
    manualMap.set(`${m.symbol}|${m.price_date}`, Number(m.manual_price));
  }

  let symbolsSynced = 0;
  let priceRowsUpserted = 0;

  await runWithConcurrency(allSymbols, 5, async (symbol) => {
    try {
      const history = await fetchHistoricalPrices(symbol, fromDate, now);
      if (history.length === 0) return;

      const upsertRows = history.map((pt) => {
        const manual = manualMap.get(`${symbol}|${pt.date}`) ?? null;
        return {
          symbol,
          price_date: pt.date,
          close: pt.close,
          adj_close: pt.adjClose,
          manual_price: manual,
          source: manual !== null ? "manual" : "yahoo",
          updated_at: new Date().toISOString(),
        };
      });

      const { error } = await supabase
        .from("prices")
        .upsert(upsertRows, { onConflict: "symbol,price_date" });

      if (error) {
        errors.push(`prices upsert ${symbol}: ${error.message}`);
      } else {
        symbolsSynced += 1;
        priceRowsUpserted += upsertRows.length;
      }
    } catch (err) {
      errors.push(`history ${symbol}: ${err instanceof Error ? err.message : String(err)}`);
    }
  });

  // Refresh quote_cache in one batched call
  let quotesUpdated = 0;
  try {
    const { quotes } = await fetchQuotes(allSymbols);
    const cacheRows = [...quotes.values()].map((q) => ({
      symbol: q.symbol,
      price: q.price,
      daily_change: q.dailyChange,
      currency: q.currency,
      fetched_at: q.asOf,
    }));
    if (cacheRows.length > 0) {
      const { error } = await supabase
        .from("quote_cache")
        .upsert(cacheRows, { onConflict: "symbol" });
      if (!error) quotesUpdated = cacheRows.length;
    }
  } catch (err) {
    errors.push(`quote_cache: ${err instanceof Error ? err.message : String(err)}`);
  }

  // Compute and save daily_snapshots if H1 is locked and not deferred by caller
  let snapshotsUpserted = 0;
  const h1Locked = isLocked(now, new Date(season.h1_lock_at));
  if (h1Locked && !options?.skipSnapshot) {
    const snapshotDate = now.toISOString().slice(0, 10);
    const snapCount = await computeAndStoreDailySnapshot(season, snapshotDate);
    snapshotsUpserted = snapCount;
  }

  return {
    ok: errors.length === 0 || symbolsSynced > 0,
    symbolsSynced,
    priceRowsUpserted,
    quotesUpdated,
    snapshotsUpserted,
    errors,
  };
}

/**
 * Locks portfolios for a half and captures immutable display entry_prices (Task 2.2).
 * For H2 (PRD §4.6), carries over H1 holdings for any participant who did not submit a new H2 portfolio.
 */
export async function lockHalfAndCaptureEntryPrices(
  seasonId: string,
  half: 1 | 2,
  options?: { force?: boolean },
): Promise<LockSummary> {
  const supabase = createServiceRoleClient();
  if (!supabase) {
    return {
      ok: false,
      half,
      portfoliosLocked: 0,
      carriedOverToH2: 0,
      entryPricesCaptured: 0,
      error: "Missing SUPABASE_SERVICE_ROLE_KEY",
    };
  }

  const { data: seasonData } = await supabase
    .from("seasons")
    .select("*")
    .eq("id", seasonId)
    .single();

  if (!seasonData) {
    return {
      ok: false,
      half,
      portfoliosLocked: 0,
      carriedOverToH2: 0,
      entryPricesCaptured: 0,
      error: "Season not found",
    };
  }
  const season = seasonData as SeasonRow;
  const lockAt = new Date(half === 1 ? season.h1_lock_at : season.h2_lock_at);
  const entryDate = half === 1 ? season.h1_entry_date : season.h2_entry_date;

  if (!options?.force && !isLocked(new Date(), lockAt)) {
    return {
      ok: false,
      half,
      portfoliosLocked: 0,
      carriedOverToH2: 0,
      entryPricesCaptured: 0,
      error: "Lock time has not passed yet",
    };
  }

  const { data: participants } = await supabase
    .from("participants")
    .select("id")
    .eq("season_id", season.id);
  const participantIds = (participants ?? []).map((p) => p.id);

  // H2 Carry-over rule (PRD §4.6): copy locked H1 holdings for anyone without submitted H2
  let carriedOverToH2 = 0;
  if (half === 2 && participantIds.length > 0) {
    const [{ data: h1Portfolios }, { data: h2Portfolios }] = await Promise.all([
      supabase
        .from("portfolios")
        .select("id, participant_id")
        .in("participant_id", participantIds)
        .eq("half", 1)
        .in("status", ["submitted", "locked"]),
      supabase
        .from("portfolios")
        .select("id, participant_id, status")
        .in("participant_id", participantIds)
        .eq("half", 2),
    ]);

    const h2SubmittedSet = new Set(
      (h2Portfolios ?? [])
        .filter((p) => p.status === "submitted" || p.status === "locked")
        .map((p) => p.participant_id),
    );

    for (const h1Po of h1Portfolios ?? []) {
      if (h2SubmittedSet.has(h1Po.participant_id)) continue;

      const { data: h1Holdings } = await supabase
        .from("holdings")
        .select("symbol, weight")
        .eq("portfolio_id", h1Po.id);

      if (!h1Holdings || h1Holdings.length === 0) continue;

      const { data: newH2 } = await supabase
        .from("portfolios")
        .upsert(
          {
            participant_id: h1Po.participant_id,
            half: 2,
            status: "draft",
            updated_at: new Date().toISOString(),
          },
          { onConflict: "participant_id,half" },
        )
        .select("id")
        .single();

      if (!newH2) continue;

      await supabase.from("holdings").delete().eq("portfolio_id", newH2.id);
      await supabase.from("holdings").insert(
        h1Holdings.map((h) => ({
          portfolio_id: newH2.id,
          symbol: h.symbol,
          weight: h.weight,
        })),
      );
      await supabase
        .from("portfolios")
        .update({ status: "locked", submitted_at: new Date().toISOString() })
        .eq("id", newH2.id);
      carriedOverToH2 += 1;
    }
  }

  // Lock all submitted portfolios for this half
  let portfoliosLocked = 0;
  if (participantIds.length > 0) {
    const { data: lockedRows } = await supabase
      .from("portfolios")
      .update({ status: "locked", updated_at: new Date().toISOString() })
      .in("participant_id", participantIds)
      .eq("half", half)
      .eq("status", "submitted")
      .select("id");
    portfoliosLocked = lockedRows?.length ?? 0;
  }

  // Collect all symbols held in this half + USDILS=X
  const { data: halfPortfolios } = await supabase
    .from("portfolios")
    .select("id")
    .in("participant_id", participantIds.length ? participantIds : ["00000000-0000-0000-0000-000000000000"])
    .eq("half", half);

  const halfPoIds = (halfPortfolios ?? []).map((p) => p.id);
  const { data: heldRows } =
    halfPoIds.length > 0
      ? await supabase.from("holdings").select("symbol").in("portfolio_id", halfPoIds)
      : { data: [] };

  const symbolsToCapture = new Set<string>(["USDILS=X", "SPY", "QQQ", "^TA125.TA"]);
  for (const r of heldRows ?? []) symbolsToCapture.add(r.symbol);

  // Capture immutable entry_prices on/before entryDate from prices table (or live Yahoo fetch).
  // If an earlier fallback date was stored (e.g. Dec 30 before Yahoo published Dec 31), upgrade once
  // to the exact entryDate close when it arrives, then stay immutable forever.
  let entryPricesCaptured = 0;
  const fromDate = daysBefore(entryDate, 10);
  const toDate = new Date(`${entryDate}T23:59:59Z`);

  for (const sym of symbolsToCapture) {
    const { data: existingEntry } = await supabase
      .from("entry_prices")
      .select("symbol, price_date")
      .eq("season_id", season.id)
      .eq("half", half)
      .eq("symbol", sym)
      .maybeSingle();

    if (existingEntry && existingEntry.price_date >= entryDate) continue;

    let displayClose: number | null = null;
    let actualDate = "";

    const { data: dbPrice } = await supabase
      .from("prices")
      .select("price_date, close, manual_price")
      .eq("symbol", sym)
      .lte("price_date", entryDate)
      .order("price_date", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (dbPrice) {
      displayClose = Number(dbPrice.manual_price ?? dbPrice.close);
      actualDate = dbPrice.price_date;
    }

    // If we don't yet have the exact target entryDate in `prices`, try fetching directly from Yahoo
    if (!dbPrice || dbPrice.price_date < entryDate) {
      try {
        const hist = await fetchHistoricalPrices(sym, fromDate, toDate);
        const last = hist[hist.length - 1];
        if (last && last.date <= entryDate && (!actualDate || last.date > actualDate)) {
          displayClose = last.close;
          actualDate = last.date;
          await supabase.from("prices").upsert(
            {
              symbol: sym,
              price_date: last.date,
              close: last.close,
              adj_close: last.adjClose,
              source: "yahoo",
            },
            { onConflict: "symbol,price_date" },
          );
        }
      } catch {
        // Keep dbPrice fallback if Yahoo unavailable right now
      }
    }

    if (displayClose && displayClose > 0 && actualDate) {
      if (existingEntry) {
        if (actualDate > existingEntry.price_date && actualDate <= entryDate) {
          const { error } = await supabase
            .from("entry_prices")
            .update({
              display_close: displayClose,
              price_date: actualDate,
              locked_at: new Date().toISOString(),
            })
            .eq("season_id", season.id)
            .eq("half", half)
            .eq("symbol", sym);
          if (!error) entryPricesCaptured += 1;
        }
      } else {
        const { error } = await supabase.from("entry_prices").insert({
          season_id: season.id,
          half,
          symbol: sym,
          display_close: displayClose,
          price_date: actualDate,
        });
        if (!error) entryPricesCaptured += 1;
      }
    }
  }

  return {
    ok: true,
    half,
    portfoliosLocked,
    carriedOverToH2,
    entryPricesCaptured,
  };
}

export async function storeDailySnapshotForSeason(
  seasonId: string,
  snapshotDate = new Date().toISOString().slice(0, 10),
): Promise<number> {
  const supabase = createServiceRoleClient();
  if (!supabase) return 0;

  const { data: seasonData } = await supabase
    .from("seasons")
    .select("*")
    .eq("id", seasonId)
    .maybeSingle();

  if (!seasonData) return 0;
  return computeAndStoreDailySnapshot(seasonData as SeasonRow, snapshotDate);
}

async function computeAndStoreDailySnapshot(
  season: SeasonRow,
  snapshotDate: string,
): Promise<number> {
  const supabase = createServiceRoleClient();
  if (!supabase) return 0;

  const [
    { data: partRows },
    { data: poRows },
    { data: instRows },
    { data: entryRows },
    { data: delistRows },
    { data: rebalanceRows },
  ] = await Promise.all([
    supabase.from("participants").select("id, name, kind, user_id").eq("season_id", season.id),
    supabase.from("portfolios").select("id, participant_id, half, status"),
    supabase.from("instruments").select("symbol, name, exchange, currency, sector, country"),
    supabase
      .from("entry_prices")
      .select("half, symbol, display_close")
      .eq("season_id", season.id),
    supabase.from("delistings").select("symbol, freeze_date, last_price"),
    supabase
      .from("daily_rebalances")
      .select("participant_id, effective_date, holdings")
      .order("effective_date", { ascending: true }),
  ]);

  const participantIds = (partRows ?? []).map((p) => p.id);
  const poIds = (poRows ?? [])
    .filter((po) => participantIds.includes(po.participant_id))
    .map((p) => p.id);
  const { data: holdingRows } =
    poIds.length > 0
      ? await supabase.from("holdings").select("portfolio_id, symbol, weight").in("portfolio_id", poIds)
      : { data: [] };

  // Collect exact symbols required for snapshot evaluation & fetch paginated prices (avoids 1,000-row cap)
  const neededSymbols = new Set<string>(["SPY", "QQQ", "^TA125.TA", "USDILS=X"]);
  for (const h of holdingRows ?? []) neededSymbols.add(h.symbol);
  for (const r of rebalanceRows ?? []) {
    const items = Array.isArray(r.holdings)
      ? (r.holdings as { symbol?: string }[])
      : [];
    for (const item of items) {
      if (item.symbol) neededSymbols.add(item.symbol);
    }
  }
  const symbolList = [...neededSymbols];
  const minPriceDate = daysBefore(season.h1_entry_date, 10).toISOString().slice(0, 10);

  const priceRows = await fetchAllPages<{
    symbol: string;
    price_date: string;
    close: number;
    adj_close: number;
    manual_price: number | null;
  }>((from, to) =>
    supabase
      .from("prices")
      .select("symbol, price_date, close, adj_close, manual_price")
      .in("symbol", symbolList)
      .gte("price_date", minPriceDate)
      .order("price_date", { ascending: true })
      .order("symbol", { ascending: true })
      .range(from, to),
  );

  const holdingsByPo = new Map<string, { symbol: string; weight: number }[]>();
  for (const h of holdingRows ?? []) {
    const arr = holdingsByPo.get(h.portfolio_id) ?? [];
    arr.push({ symbol: h.symbol, weight: Number(h.weight) });
    holdingsByPo.set(h.portfolio_id, arr);
  }

  const rebalancesByParticipant = new Map<
    string,
    { effectiveDate: string; holdings: { symbol: string; weight: number }[] }[]
  >();
  for (const r of rebalanceRows ?? []) {
    const arr = rebalancesByParticipant.get(r.participant_id) ?? [];
    arr.push({
      effectiveDate: r.effective_date,
      holdings: Array.isArray(r.holdings)
        ? (r.holdings as { symbol: string; weight: number }[])
        : [],
    });
    rebalancesByParticipant.set(r.participant_id, arr);
  }

  const participants: CompetitionParticipantInput[] = (partRows ?? []).map((p) => {
    const h1Po = (poRows ?? []).find((po) => po.participant_id === p.id && po.half === 1);
    const h2Po = (poRows ?? []).find((po) => po.participant_id === p.id && po.half === 2);
    return {
      id: p.id,
      name: p.name,
      kind: p.kind as ParticipantKind,
      userId: p.user_id,
      h1Status: (h1Po?.status as PortfolioStatus) ?? "none",
      h1Holdings: h1Po ? holdingsByPo.get(h1Po.id) ?? [] : [],
      h2Holdings: h2Po ? holdingsByPo.get(h2Po.id) ?? [] : null,
      dailyRebalances: rebalancesByParticipant.get(p.id),
    };
  });

  const instruments: Record<string, CompetitionInstrument> = {};
  for (const i of instRows ?? []) instruments[i.symbol] = i;

  const pricesBySymbol: Record<string, CompetitionPricePoint[]> = {};
  for (const pr of priceRows ?? []) {
    const arr = pricesBySymbol[pr.symbol] ?? [];
    arr.push({
      date: pr.price_date,
      close: Number(pr.close),
      adjClose: Number(pr.adj_close),
      manualPrice: pr.manual_price !== null ? Number(pr.manual_price) : null,
    });
    pricesBySymbol[pr.symbol] = arr;
  }

  const h1Display: Record<string, number> = {};
  const h2Display: Record<string, number> = {};
  for (const ep of entryRows ?? []) {
    if (ep.half === 1) h1Display[ep.symbol] = Number(ep.display_close);
    if (ep.half === 2) h2Display[ep.symbol] = Number(ep.display_close);
  }

  const delistings: Record<string, CompetitionDelisting> = {};
  for (const d of delistRows ?? []) {
    delistings[d.symbol] = {
      symbol: d.symbol,
      freezeDate: d.freeze_date,
      lastPrice: Number(d.last_price),
    };
  }

  const h2Started = isLocked(new Date(), new Date(season.h2_lock_at));
  const { entries } = computeLeaderboard(participants, {
    instruments,
    pricesBySymbol,
    h1EntryDate: season.h1_entry_date,
    h1EntryDisplayPrices: h1Display,
    h2EntryDate: h2Started ? season.h2_entry_date : null,
    h2EntryDisplayPrices: h2Started ? h2Display : undefined,
    delistings,
  });

  const rowsToUpsert = entries
    .filter((e) => e.totalReturn !== null)
    .map((e) => ({
      participant_id: e.id,
      snapshot_date: snapshotDate,
      h1_return: e.h1Return,
      h2_return: e.h2Return,
      total_return: e.totalReturn!,
      ils_return: e.ilsReturn,
      daily_change: e.dailyChange,
      rank: e.rank,
    }));

  if (rowsToUpsert.length === 0) return 0;

  const { error } = await supabase
    .from("daily_snapshots")
    .upsert(rowsToUpsert, { onConflict: "participant_id,snapshot_date" });

  return error ? 0 : rowsToUpsert.length;
}
