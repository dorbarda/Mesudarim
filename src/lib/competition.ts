import {
  computeActiveTraderNav,
  type RebalanceSnapshot,
} from "@/lib/active-trader";
import {
  halfReturn,
  holdingContribution,
  holdingReturn,
  ilsAdjustedReturn,
  rankParticipants,
  totalReturn,
} from "@/lib/scoring";
import type { ParticipantKind, PortfolioStatus } from "@/lib/supabase/types";

export interface CompetitionPricePoint {
  date: string;
  close: number;
  adjClose: number;
  manualPrice?: number | null;
}

export interface CompetitionDelisting {
  symbol: string;
  freezeDate: string;
  lastPrice: number;
}

export interface CompetitionInstrument {
  symbol: string;
  name: string;
  exchange: string | null;
  currency: string;
  sector?: string | null;
  country?: string | null;
}

export interface CompetitionHoldingInput {
  symbol: string;
  weight: number;
}

export interface CompetitionParticipantInput {
  id: string;
  name: string;
  kind: ParticipantKind;
  userId?: string | null;
  h1Status: PortfolioStatus | "none";
  h1Holdings: CompetitionHoldingInput[];
  h2Holdings?: CompetitionHoldingInput[] | null;
  dailyRebalances?: RebalanceSnapshot[];
  previousRank?: number | null;
  realizedVolatility?: number | null;
}

export interface EvaluatedHolding {
  symbol: string;
  name: string;
  exchange: string | null;
  currency: string;
  weight: number;
  entryDisplayPrice: number | null;
  currentPrice: number | null;
  stockReturn: number | null;
  contribution: number | null;
  dailyChange: number | null;
  delisted: boolean;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  kind: ParticipantKind;
  isMe: boolean;
  rank: number | null; // null for benchmarks
  rankDelta: number | null; // positive = moved up (e.g. +1 => ▲1), negative = moved down
  h1Return: number | null;
  h2Return: number | null;
  totalReturn: number | null;
  ilsReturn: number | null;
  dailyChange: number | null;
  top3Symbols: string[];
  h1Holdings: EvaluatedHolding[];
  h2Holdings: EvaluatedHolding[];
  h1Status: PortfolioStatus | "none";
}

export interface StockSummaryRow {
  symbol: string;
  name: string;
  exchange: string | null;
  currency: string;
  market: "US" | "IL" | "CRYPTO";
  entryPrice: number | null;
  currentPrice: number | null;
  stockReturn: number | null;
  dailyChange: number | null;
  delisted: boolean;
  holderCount: number;
  holders: { participantId: string; name: string; weight: number }[];
}

export interface SnapshotSeriesPoint {
  date: string;
  [participantId: string]: string | number;
}

export interface LeaderboardHighlights {
  bestStock: StockSummaryRow | null;
  worstStock: StockSummaryRow | null;
  top5Stocks: StockSummaryRow[];
}

export interface EvaluationContext {
  instruments: Record<string, CompetitionInstrument>;
  /** Map of symbol -> sorted ascending price history */
  pricesBySymbol: Record<string, CompetitionPricePoint[]>;
  /** Entry date YYYY-MM-DD for H1 */
  h1EntryDate: string;
  /** Optional display close overrides from entry_prices table (symbol -> close) */
  h1EntryDisplayPrices?: Record<string, number>;
  /** Entry date YYYY-MM-DD for H2 (optional if H2 not started) */
  h2EntryDate?: string | null;
  h2EntryDisplayPrices?: Record<string, number>;
  /** Optional live quote overrides (symbol -> { price, dailyChange }) */
  liveQuotes?: Record<string, { price: number; dailyChange: number | null }>;
  delistings?: Record<string, CompetitionDelisting>;
  currentUserId?: string | null;
}

function findPriceOnOrBefore(
  series: CompetitionPricePoint[] | undefined,
  targetDate: string,
): CompetitionPricePoint | null {
  if (!series || series.length === 0) return null;
  let best: CompetitionPricePoint | null = null;
  for (const pt of series) {
    if (pt.date <= targetDate) {
      best = pt;
    } else {
      break;
    }
  }
  return best ?? series[0];
}

function effectiveAdjPrice(pt: CompetitionPricePoint): number {
  return pt.manualPrice ?? pt.adjClose;
}

function effectiveDisplayPrice(pt: CompetitionPricePoint): number {
  return pt.manualPrice ?? pt.close;
}

function inferMarket(symbol: string, country?: string | null): "US" | "IL" | "CRYPTO" {
  const upper = symbol.toUpperCase();
  if (upper.endsWith(".TA") || country?.toUpperCase() === "IL") return "IL";
  if (upper.endsWith("-USD")) return "CRYPTO";
  return "US";
}

function evaluateHalfHoldings(
  holdings: CompetitionHoldingInput[],
  entryDate: string,
  displayOverrides: Record<string, number> | undefined,
  ctx: EvaluationContext,
): {
  evaluated: EvaluatedHolding[];
  halfRet: number | null;
  halfIlsRet: number | null;
  dailyChange: number | null;
} {
  if (holdings.length === 0) {
    return { evaluated: [], halfRet: null, halfIlsRet: null, dailyChange: null };
  }

  // FX rate change for USD -> ILS conversion
  const fxSeries = ctx.pricesBySymbol["USDILS=X"];
  const fxEntry = findPriceOnOrBefore(fxSeries, entryDate);
  const fxLatest = fxSeries && fxSeries.length > 0 ? fxSeries[fxSeries.length - 1] : null;
  const fxLive = ctx.liveQuotes?.["USDILS=X"]?.price;
  const usdIlsChange =
    fxEntry && (fxLive || fxLatest)
      ? (fxLive ?? effectiveAdjPrice(fxLatest!)) / effectiveAdjPrice(fxEntry) - 1
      : 0;

  const evaluated: EvaluatedHolding[] = [];
  const pricedForHalf: {
    weight: number;
    entryPrice: number;
    currentPrice: number;
    frozenPrice?: number | null;
  }[] = [];

  let ilsWeightedSum = 0;
  let dailyWeightedSum = 0;
  let dailyWeightCovered = 0;
  let pricedCount = 0;

  for (const h of holdings) {
    const sym = h.symbol.toUpperCase();
    const inst = ctx.instruments[sym];
    const series = ctx.pricesBySymbol[sym];
    const entryPt = findPriceOnOrBefore(series, entryDate);
    const latestPt = series && series.length > 0 ? series[series.length - 1] : null;
    const prevPt = series && series.length > 1 ? series[series.length - 2] : null;
    const live = ctx.liveQuotes?.[sym];
    const delisting = ctx.delistings?.[sym];

    const entryAdj = entryPt ? effectiveAdjPrice(entryPt) : null;
    const entryDisplay =
      displayOverrides?.[sym] ?? (entryPt ? effectiveDisplayPrice(entryPt) : null);

    // Current adj price for return ratio (PRD §5):
    // If live quote exists and we have latestPt, scale adjClose by live/latestClose ratio
    // so dividends remain preserved while reflecting intraday movement.
    let currentAdj: number | null = null;
    let currentDisplay: number | null = null;
    if (delisting) {
      currentAdj = delisting.lastPrice;
      currentDisplay = delisting.lastPrice;
    } else if (latestPt) {
      currentAdj = effectiveAdjPrice(latestPt);
      currentDisplay = live?.price ?? effectiveDisplayPrice(latestPt);
      if (live?.price && !latestPt.manualPrice && latestPt.close > 0) {
        currentAdj = latestPt.adjClose * (live.price / latestPt.close);
      }
    } else if (live?.price) {
      currentAdj = live.price;
      currentDisplay = live.price;
    }

    let stockRet: number | null = null;
    let contrib: number | null = null;

    if (entryAdj && entryAdj > 0 && currentAdj && currentAdj > 0) {
      const priced = {
        weight: h.weight,
        entryPrice: entryAdj,
        currentPrice: currentAdj,
        frozenPrice: delisting ? delisting.lastPrice : null,
      };
      stockRet = holdingReturn(priced);
      contrib = holdingContribution(priced);
      pricedForHalf.push(priced);
      pricedCount += 1;

      const currency = inst?.currency ?? (sym.endsWith(".TA") ? "ILA" : "USD");
      const ilsRet = ilsAdjustedReturn(
        stockRet,
        currency === "ILA" || currency === "ILS" ? "ILS" : "USD",
        usdIlsChange,
      );
      ilsWeightedSum += (h.weight / 100) * ilsRet;
    }

    let daily: number | null = null;
    if (delisting) {
      daily = 0;
    } else if (live && typeof live.dailyChange === "number") {
      daily = live.dailyChange;
    } else if (latestPt && prevPt && effectiveAdjPrice(prevPt) > 0) {
      daily = effectiveAdjPrice(latestPt) / effectiveAdjPrice(prevPt) - 1;
    }

    if (daily !== null) {
      dailyWeightedSum += (h.weight / 100) * daily;
      dailyWeightCovered += h.weight / 100;
    }

    evaluated.push({
      symbol: sym,
      name: inst?.name ?? sym,
      exchange: inst?.exchange ?? null,
      currency: inst?.currency ?? (sym.endsWith(".TA") ? "ILA" : "USD"),
      weight: h.weight,
      entryDisplayPrice: entryDisplay,
      currentPrice: currentDisplay,
      stockReturn: stockRet,
      contribution: contrib,
      dailyChange: daily,
      delisted: Boolean(delisting),
    });
  }

  // Sort holdings from largest contribution to smallest (DESIGN §5.1)
  evaluated.sort((a, b) => (b.contribution ?? -Infinity) - (a.contribution ?? -Infinity));

  const halfRet = pricedCount > 0 ? halfReturn(pricedForHalf) : null;
  const halfIlsRet = pricedCount > 0 ? ilsWeightedSum : null;
  const dailyChange = dailyWeightCovered > 0.01 ? dailyWeightedSum / dailyWeightCovered : null;

  return { evaluated, halfRet, halfIlsRet, dailyChange };
}

/**
 * Computes full leaderboard rows, competition rankings (with volatility tie-break),
 * benchmark rows (unranked), and stock highlights.
 */
export function computeLeaderboard(
  participants: CompetitionParticipantInput[],
  ctx: EvaluationContext,
): {
  entries: LeaderboardEntry[];
  allStocks: StockSummaryRow[];
  highlights: LeaderboardHighlights;
} {
  const rawEntries: LeaderboardEntry[] = participants.map((p) => {
    const h1 = evaluateHalfHoldings(
      p.h1Holdings,
      ctx.h1EntryDate,
      ctx.h1EntryDisplayPrices,
      ctx,
    );

    const hasH2 = Boolean(ctx.h2EntryDate && p.h2Holdings && p.h2Holdings.length > 0);
    const h2 = hasH2
      ? evaluateHalfHoldings(
          p.h2Holdings!,
          ctx.h2EntryDate!,
          ctx.h2EntryDisplayPrices,
          ctx,
        )
      : { evaluated: [], halfRet: null, halfIlsRet: null, dailyChange: null };

    const activeHoldings = hasH2 ? p.h2Holdings! : p.h1Holdings;
    const top3Symbols = [...activeHoldings]
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 3)
      .map((h) => h.symbol.toUpperCase());

    if (p.kind === "active_bot" && p.dailyRebalances && p.dailyRebalances.length > 0) {
      const navResult = computeActiveTraderNav({
        rebalances: p.dailyRebalances,
        h1EntryDate: ctx.h1EntryDate,
        h2EntryDate: ctx.h2EntryDate,
        pricesBySymbol: ctx.pricesBySymbol,
        instruments: ctx.instruments,
        delistings: ctx.delistings,
      });

      return {
        id: p.id,
        name: p.name,
        kind: p.kind,
        isMe: false,
        rank: null,
        rankDelta: null,
        h1Return: navResult.h1Return,
        h2Return: navResult.h2Return,
        totalReturn: navResult.totalReturn,
        ilsReturn: navResult.ilsReturn,
        dailyChange: navResult.dailyChange ?? h1.dailyChange,
        top3Symbols,
        h1Holdings: h1.evaluated,
        h2Holdings: h2.evaluated,
        h1Status: p.h1Status,
      };
    }

    const tot = h1.halfRet !== null ? totalReturn(h1.halfRet, h2.halfRet) : null;
    const totIls =
      h1.halfIlsRet !== null ? totalReturn(h1.halfIlsRet, h2.halfIlsRet) : null;

    return {
      id: p.id,
      name: p.name,
      kind: p.kind,
      isMe: Boolean(ctx.currentUserId && p.userId === ctx.currentUserId),
      rank: null,
      rankDelta: null,
      h1Return: h1.halfRet,
      h2Return: h2.halfRet,
      totalReturn: tot,
      ilsReturn: totIls,
      dailyChange: hasH2 ? h2.dailyChange : h1.dailyChange,
      top3Symbols,
      h1Holdings: h1.evaluated,
      h2Holdings: h2.evaluated,
      h1Status: p.h1Status,
    };
  });

  // Rank competitors (humans + bots) via src/lib/scoring.ts; benchmarks remain unranked (PRD §4.9 & DESIGN §5.1)
  const competitors = rawEntries.filter((e) => e.kind !== "benchmark");
  const benchmarks = rawEntries.filter((e) => e.kind === "benchmark");
  const prevRankById = new Map(participants.map((p) => [p.id, p.previousRank ?? null]));
  const volById = new Map(participants.map((p) => [p.id, p.realizedVolatility ?? null]));

  const rankedCompetitors = rankParticipants(
    competitors.map((c) => ({
      ...c,
      total: c.totalReturn ?? -999,
      volatility: volById.get(c.id) ?? null,
    })),
  ).map((c) => {
    const rank = c.totalReturn !== null ? c.rank : null;
    const prevRank = prevRankById.get(c.id) ?? null;
    const rankDelta = rank !== null && prevRank !== null ? prevRank - rank : null;
    return {
      id: c.id,
      name: c.name,
      kind: c.kind,
      isMe: c.isMe,
      rank,
      rankDelta,
      h1Return: c.h1Return,
      h2Return: c.h2Return,
      totalReturn: c.totalReturn,
      ilsReturn: c.ilsReturn,
      dailyChange: c.dailyChange,
      top3Symbols: c.top3Symbols,
      h1Holdings: c.h1Holdings,
      h2Holdings: c.h2Holdings,
      h1Status: c.h1Status,
    };
  });

  // Interleave benchmarks sorted by totalReturn cleanly alongside competitors
  const combined = [...rankedCompetitors, ...benchmarks].sort(
    (a, b) => (b.totalReturn ?? -Infinity) - (a.totalReturn ?? -Infinity),
  );

  // Aggregate all stocks held by competitors (excluding benchmarks)
  const stockMap = new Map<string, StockSummaryRow>();
  for (const entry of rankedCompetitors) {
    const active = entry.h2Holdings.length > 0 ? entry.h2Holdings : entry.h1Holdings;
    for (const h of active) {
      const existing = stockMap.get(h.symbol);
      if (existing) {
        existing.holders.push({
          participantId: entry.id,
          name: entry.name,
          weight: h.weight,
        });
        existing.holderCount = existing.holders.length;
      } else {
        const inst = ctx.instruments[h.symbol];
        stockMap.set(h.symbol, {
          symbol: h.symbol,
          name: h.name,
          exchange: h.exchange,
          currency: h.currency,
          market: inferMarket(h.symbol, inst?.country),
          entryPrice: h.entryDisplayPrice,
          currentPrice: h.currentPrice,
          stockReturn: h.stockReturn,
          dailyChange: h.dailyChange,
          delisted: h.delisted,
          holderCount: 1,
          holders: [{ participantId: entry.id, name: entry.name, weight: h.weight }],
        });
      }
    }
  }

  const allStocks = [...stockMap.values()].sort(
    (a, b) => (b.stockReturn ?? -Infinity) - (a.stockReturn ?? -Infinity),
  );

  const pricedStocks = allStocks.filter((s) => s.stockReturn !== null);
  const highlights: LeaderboardHighlights = {
    bestStock: pricedStocks[0] ?? null,
    worstStock: pricedStocks.length > 0 ? pricedStocks[pricedStocks.length - 1] : null,
    top5Stocks: pricedStocks.slice(0, 5),
  };

  return { entries: combined, allStocks, highlights };
}
