import "server-only";
import { annualizedVolatility } from "@/lib/analytics";
import { getActiveSeason } from "@/lib/auth";
import {
  computeLeaderboard,
  type CompetitionDelisting,
  type CompetitionInstrument,
  type CompetitionParticipantInput,
  type CompetitionPricePoint,
  type LeaderboardEntry,
  type LeaderboardHighlights,
  type SnapshotSeriesPoint,
  type StockSummaryRow,
} from "@/lib/competition";
import { isLocked } from "@/lib/rules";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/supabase/server";
import { fetchAllPages } from "@/lib/supabase/pagination";
import type {
  DailyRebalanceRow,
  ParticipantKind,
  PortfolioStatus,
  SeasonRow,
} from "@/lib/supabase/types";

export interface CompetitionSnapshotData {
  season: SeasonRow;
  h1Locked: boolean;
  h2Locked: boolean;
  entries: LeaderboardEntry[];
  allStocks: StockSummaryRow[];
  highlights: LeaderboardHighlights;
  chartSeries: SnapshotSeriesPoint[];
  rebalancesByParticipant: Record<string, DailyRebalanceRow[]>;
  lastPriceUpdatedAt: string | null;
}

const DEMO_FALLBACK_DATA: Omit<CompetitionSnapshotData, "season" | "h1Locked" | "h2Locked"> = {
  entries: [
    {
      id: "p-dor",
      name: "דור",
      kind: "human",
      isMe: true,
      rank: 1,
      rankDelta: 1,
      h1Return: 0.2341,
      h2Return: null,
      totalReturn: 0.2341,
      ilsReturn: 0.251,
      dailyChange: 0.012,
      top3Symbols: ["NVDA", "SOFI", "NXSN.TA"],
      h1Status: "locked",
      h1Holdings: [
        {
          symbol: "NVDA",
          name: "NVIDIA Corporation",
          exchange: "NASDAQ",
          currency: "USD",
          weight: 20,
          entryDisplayPrice: 129.86,
          currentPrice: 168.53,
          stockReturn: 0.2978,
          contribution: 0.05956,
          dailyChange: 0.021,
          delisted: false,
        },
        {
          symbol: "NXSN.TA",
          name: "נקסט ויז'ן",
          exchange: "TLV",
          currency: "ILA",
          weight: 20,
          entryDisplayPrice: 20090,
          currentPrice: 26318,
          stockReturn: 0.31,
          contribution: 0.062,
          dailyChange: 0.014,
          delisted: false,
        },
        {
          symbol: "SOFI",
          name: "SoFi Technologies",
          exchange: "NASDAQ",
          currency: "USD",
          weight: 20,
          entryDisplayPrice: 15.2,
          currentPrice: 18.85,
          stockReturn: 0.2401,
          contribution: 0.04802,
          dailyChange: 0.008,
          delisted: false,
        },
        {
          symbol: "OSCR",
          name: "Oscar Health",
          exchange: "NYSE",
          currency: "USD",
          weight: 20,
          entryDisplayPrice: 14.1,
          currentPrice: 17.0,
          stockReturn: 0.2057,
          contribution: 0.04114,
          dailyChange: 0.01,
          delisted: false,
        },
        {
          symbol: "TEVA.TA",
          name: "טבע",
          exchange: "TLV",
          currency: "ILA",
          weight: 20,
          entryDisplayPrice: 12820,
          currentPrice: 14319,
          stockReturn: 0.1169,
          contribution: 0.02338,
          dailyChange: 0.007,
          delisted: false,
        },
      ],
      h2Holdings: [],
    },
    {
      id: "p-spy",
      name: "SPY",
      kind: "benchmark",
      isMe: false,
      rank: null,
      rankDelta: null,
      h1Return: 0.0846,
      h2Return: null,
      totalReturn: 0.0846,
      ilsReturn: 0.098,
      dailyChange: 0.004,
      top3Symbols: ["SPY"],
      h1Status: "locked",
      h1Holdings: [
        {
          symbol: "SPY",
          name: "SPDR S&P 500 ETF",
          exchange: "NYSEARCA",
          currency: "USD",
          weight: 100,
          entryDisplayPrice: 724.36,
          currentPrice: 785.64,
          stockReturn: 0.0846,
          contribution: 0.0846,
          dailyChange: 0.004,
          delisted: false,
        },
      ],
      h2Holdings: [],
    },
  ],
  allStocks: [],
  highlights: { bestStock: null, worstStock: null, top5Stocks: [] },
  chartSeries: [],
  rebalancesByParticipant: {},
  lastPriceUpdatedAt: null,
};

export async function loadCompetitionData(
  currentUserId: string | null,
): Promise<CompetitionSnapshotData> {
  const season = await getActiveSeason();
  const now = new Date();
  const h1Locked = isLocked(now, new Date(season.h1_lock_at));
  const h2Locked = isLocked(now, new Date(season.h2_lock_at));

  if (!isSupabaseConfigured()) {
    return {
      season,
      h1Locked,
      h2Locked,
      ...DEMO_FALLBACK_DATA,
    };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return {
      season,
      h1Locked,
      h2Locked,
      ...DEMO_FALLBACK_DATA,
    };
  }

  const [
    { data: partRows },
    { data: poRows },
    { data: instRows },
    { data: entryRows },
    { data: quoteRows },
    { data: delistRows },
    { data: rebalanceRows },
  ] = await Promise.all([
    supabase
      .from("participants")
      .select("id, name, kind, user_id, is_hidden")
      .eq("season_id", season.id)
      .order("name", { ascending: true }),
    supabase.from("portfolios").select("id, participant_id, half, status"),
    supabase
      .from("instruments")
      .select("symbol, name, exchange, currency, sector, country"),
    supabase
      .from("entry_prices")
      .select("half, symbol, display_close")
      .eq("season_id", season.id),
    supabase.from("quote_cache").select("symbol, price, daily_change, fetched_at"),
    supabase.from("delistings").select("symbol, freeze_date, last_price"),
    supabase
      .from("daily_rebalances")
      .select("id, participant_id, effective_date, holdings, trades_diff, turnover, note, created_at, updated_at")
      .order("effective_date", { ascending: false }),
  ]);

  const participantIds = (partRows ?? []).map((p) => p.id);
  const poIds = (poRows ?? [])
    .filter((po) => participantIds.includes(po.participant_id))
    .map((p) => p.id);
  // Note: RLS automatically hides non-owner holdings before lock!
  const { data: holdingRows } =
    poIds.length > 0
      ? await supabase
          .from("holdings")
          .select("portfolio_id, symbol, weight")
          .in("portfolio_id", poIds)
      : { data: [] };

  // Determine exact symbols needed for competition scoring (avoids pulling unrelated market universe rows)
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

  // Fetch prices starting 10 days before H1 entry date (paginated so >1,000 rows never truncate!)
  const minPriceDateObj = new Date(`${season.h1_entry_date}T00:00:00Z`);
  minPriceDateObj.setUTCDate(minPriceDateObj.getUTCDate() - 10);
  const minPriceDate = minPriceDateObj.toISOString().slice(0, 10);

  const [priceRows, snapshotRows] = await Promise.all([
    fetchAllPages<{
      symbol: string;
      price_date: string;
      close: number;
      adj_close: number;
      manual_price: number | null;
      updated_at: string | null;
    }>((from, to) =>
      supabase
        .from("prices")
        .select("symbol, price_date, close, adj_close, manual_price, updated_at")
        .in("symbol", symbolList)
        .gte("price_date", minPriceDate)
        .order("price_date", { ascending: true })
        .order("symbol", { ascending: true })
        .range(from, to),
    ),
    participantIds.length > 0
      ? fetchAllPages<{
          participant_id: string;
          snapshot_date: string;
          total_return: number;
          rank: number | null;
        }>((from, to) =>
          supabase
            .from("daily_snapshots")
            .select("participant_id, snapshot_date, total_return, rank")
            .in("participant_id", participantIds)
            .order("snapshot_date", { ascending: true })
            .order("participant_id", { ascending: true })
            .range(from, to),
        )
      : Promise.resolve([]),
  ]);

  const holdingsByPo = new Map<string, { symbol: string; weight: number }[]>();
  for (const h of holdingRows ?? []) {
    const arr = holdingsByPo.get(h.portfolio_id) ?? [];
    arr.push({ symbol: h.symbol, weight: Number(h.weight) });
    holdingsByPo.set(h.portfolio_id, arr);
  }

  const rebalancesByParticipant: Record<string, DailyRebalanceRow[]> = {};
  for (const r of rebalanceRows ?? []) {
    const row: DailyRebalanceRow = {
      id: r.id,
      participant_id: r.participant_id,
      effective_date: r.effective_date,
      holdings: Array.isArray(r.holdings)
        ? (r.holdings as { symbol: string; weight: number }[])
        : [],
      trades_diff: Array.isArray(r.trades_diff) ? r.trades_diff : [],
      turnover: Number(r.turnover ?? 0),
      note: r.note,
      created_at: r.created_at,
      updated_at: r.updated_at,
    };
    const arr = rebalancesByParticipant[r.participant_id] ?? [];
    arr.push(row);
    rebalancesByParticipant[r.participant_id] = arr;
  }

  // Determine previous snapshot rank per participant (second-to-last distinct snapshot date)
  const snapshotDates = [...new Set((snapshotRows ?? []).map((s) => s.snapshot_date))].sort();
  const prevDate = snapshotDates.length >= 2 ? snapshotDates[snapshotDates.length - 2] : null;
  const prevRankByParticipant = new Map<string, number>();
  if (prevDate) {
    for (const s of snapshotRows ?? []) {
      if (s.snapshot_date === prevDate && s.rank !== null) {
        prevRankByParticipant.set(s.participant_id, s.rank);
      }
    }
  }

  // Compute realized volatility from daily_snapshots for PRD §4.14 tie-breaker
  const snapsByParticipant = new Map<string, number[]>();
  for (const s of snapshotRows ?? []) {
    const arr = snapsByParticipant.get(s.participant_id) ?? [];
    arr.push(Number(s.total_return));
    snapsByParticipant.set(s.participant_id, arr);
  }
  const realizedVolByParticipant = new Map<string, number | null>();
  for (const [pid, totSeries] of snapsByParticipant.entries()) {
    if (totSeries.length < 3) {
      realizedVolByParticipant.set(pid, null);
      continue;
    }
    const dailyR: number[] = [];
    for (let i = 1; i < totSeries.length; i++) {
      const prevW = 1 + totSeries[i - 1];
      const currW = 1 + totSeries[i];
      if (prevW > 0) dailyR.push(currW / prevW - 1);
    }
    realizedVolByParticipant.set(pid, annualizedVolatility(dailyR));
  }

  const participants: CompetitionParticipantInput[] = (partRows ?? []).map((p) => {
    const h1Po = (poRows ?? []).find((po) => po.participant_id === p.id && po.half === 1);
    const h2Po = (poRows ?? []).find((po) => po.participant_id === p.id && po.half === 2);
    const rebs = rebalancesByParticipant[p.id] ?? [];
    return {
      id: p.id,
      name: p.name,
      kind: p.kind as ParticipantKind,
      userId: p.user_id,
      h1Status: (h1Po?.status as PortfolioStatus) ?? "none",
      h1Holdings: h1Po ? holdingsByPo.get(h1Po.id) ?? [] : [],
      h2Holdings: h2Po ? holdingsByPo.get(h2Po.id) ?? [] : null,
      dailyRebalances: rebs.map((r) => ({
        effectiveDate: r.effective_date,
        holdings: r.holdings,
        note: r.note,
      })),
      previousRank: prevRankByParticipant.get(p.id) ?? null,
      realizedVolatility: realizedVolByParticipant.get(p.id) ?? null,
    };
  });

  const instruments: Record<string, CompetitionInstrument> = {};
  for (const i of instRows ?? []) instruments[i.symbol] = i;

  const pricesBySymbol: Record<string, CompetitionPricePoint[]> = {};
  let lastPriceUpdatedAt: string | null = null;
  for (const pr of priceRows ?? []) {
    const arr = pricesBySymbol[pr.symbol] ?? [];
    arr.push({
      date: pr.price_date,
      close: Number(pr.close),
      adjClose: Number(pr.adj_close),
      manualPrice: pr.manual_price !== null ? Number(pr.manual_price) : null,
    });
    pricesBySymbol[pr.symbol] = arr;
    if (pr.updated_at && (!lastPriceUpdatedAt || pr.updated_at > lastPriceUpdatedAt)) {
      lastPriceUpdatedAt = pr.updated_at;
    }
  }

  const h1Display: Record<string, number> = {};
  const h2Display: Record<string, number> = {};
  for (const ep of entryRows ?? []) {
    if (ep.half === 1) h1Display[ep.symbol] = Number(ep.display_close);
    if (ep.half === 2) h2Display[ep.symbol] = Number(ep.display_close);
  }

  const liveQuotes: Record<string, { price: number; dailyChange: number | null }> = {};
  for (const q of quoteRows ?? []) {
    liveQuotes[q.symbol] = {
      price: Number(q.price),
      dailyChange: q.daily_change !== null ? Number(q.daily_change) : null,
    };
    if (q.fetched_at && (!lastPriceUpdatedAt || q.fetched_at > lastPriceUpdatedAt)) {
      lastPriceUpdatedAt = q.fetched_at;
    }
  }

  const delistings: Record<string, CompetitionDelisting> = {};
  for (const d of delistRows ?? []) {
    delistings[d.symbol] = {
      symbol: d.symbol,
      freezeDate: d.freeze_date,
      lastPrice: Number(d.last_price),
    };
  }

  const { entries, allStocks, highlights } = computeLeaderboard(participants, {
    instruments,
    pricesBySymbol,
    h1EntryDate: season.h1_entry_date,
    h1EntryDisplayPrices: h1Display,
    h2EntryDate: h2Locked ? season.h2_entry_date : null,
    h2EntryDisplayPrices: h2Locked ? h2Display : undefined,
    liveQuotes,
    delistings,
    currentUserId,
  });

  // Build chart series from daily_snapshots (percent values rounded to 2 decimals)
  const byDate = new Map<string, SnapshotSeriesPoint>();
  for (const snap of snapshotRows ?? []) {
    const dateKey = String(snap.snapshot_date);
    const pt: SnapshotSeriesPoint = byDate.get(dateKey) ?? { date: dateKey };
    pt[String(snap.participant_id)] = Math.round(Number(snap.total_return) * 10000) / 100;
    byDate.set(dateKey, pt);
  }
  const chartSeries = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));

  return {
    season,
    h1Locked,
    h2Locked,
    entries,
    allStocks,
    highlights,
    chartSeries,
    rebalancesByParticipant,
    lastPriceUpdatedAt,
  };
}
