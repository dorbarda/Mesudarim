import "server-only";
import {
  alignReturnMaps,
  annualizedVolatility,
  buildPortfolioDailyReturnMap,
  calculateBeta,
  maxDrawdown,
  pearsonCorrelation,
  sharpeRatio,
  simpleReturnSeries,
  type DatePrice,
} from "@/lib/analytics";
import type { LeaderboardEntry } from "@/lib/competition";
import type { ParticipantKind } from "@/lib/supabase/types";
import { fetchHistoricalPrices, fetchQuote } from "@/lib/prices";

export interface CompareParticipantRow {
  id: string;
  name: string;
  kind: ParticipantKind;
  isMe: boolean;
  totalReturn: number | null;
  volatility: number | null;
  betaSpy: number | null;
  sharpe: number | null;
  maxDrawdown: number | null;
  holdingCount: number;
}

export interface SimilarPairRow {
  idA: string;
  nameA: string;
  idB: string;
  nameB: string;
  correlation: number;
  sharedSymbols: string[];
}

export interface CompareData {
  rows: CompareParticipantRow[];
  similarPairs: SimilarPairRow[];
  riskFreeRate: number;
}

const compareHistoryCache = new Map<string, { fetchedAt: number; points: DatePrice[] }>();
const TTL_MS = 60 * 60 * 1000;

async function getOneYearHistory(symbol: string): Promise<DatePrice[]> {
  const hit = compareHistoryCache.get(symbol);
  if (hit && Date.now() - hit.fetchedAt < TTL_MS) return hit.points;

  const now = new Date();
  const oneYearAgo = new Date(now);
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

  try {
    const raw = await fetchHistoricalPrices(symbol, oneYearAgo, now);
    const points = raw.map((r) => ({ date: r.date, price: r.adjClose }));
    if (points.length > 0) {
      compareHistoryCache.set(symbol, { fetchedAt: Date.now(), points });
    }
    return points;
  } catch {
    return [];
  }
}

export async function computeCompareData(
  entries: LeaderboardEntry[],
): Promise<CompareData> {
  const activeEntries = entries.filter(
    (e) => (e.h2Holdings.length > 0 ? e.h2Holdings : e.h1Holdings).length > 0,
  );

  const symbolSet = new Set<string>(["SPY"]);
  for (const e of activeEntries) {
    const list = e.h2Holdings.length > 0 ? e.h2Holdings : e.h1Holdings;
    for (const h of list) symbolSet.add(h.symbol);
  }

  let riskFreeRate = 0.043;
  try {
    const q = await fetchQuote("^IRX");
    if (q && q.price > 0 && q.price < 20) riskFreeRate = q.price / 100;
  } catch {
    // Keep default
  }

  const symbols = [...symbolSet];
  const returnMapBySymbol = new Map<string, Map<string, number>>();
  const chunkSize = 6;
  for (let i = 0; i < symbols.length; i += chunkSize) {
    const chunk = symbols.slice(i, i + chunkSize);
    const res = await Promise.all(
      chunk.map(async (s) => [s, simpleReturnSeries(await getOneYearHistory(s))] as const),
    );
    for (const [s, m] of res) returnMapBySymbol.set(s, m);
  }

  const spyReturns = returnMapBySymbol.get("SPY") ?? new Map<string, number>();
  const portfolioReturnById = new Map<string, Map<string, number>>();
  const symbolSetById = new Map<string, Set<string>>();

  const rows: CompareParticipantRow[] = activeEntries.map((e) => {
    const list = e.h2Holdings.length > 0 ? e.h2Holdings : e.h1Holdings;
    symbolSetById.set(e.id, new Set(list.map((h) => h.symbol)));

    const portMap = buildPortfolioDailyReturnMap(
      list.map((h) => ({ symbol: h.symbol, weight: h.weight })),
      returnMapBySymbol,
    );
    portfolioReturnById.set(e.id, portMap);

    const daily = [...portMap.values()];
    const alignedSpy = alignReturnMaps(portMap, spyReturns);

    return {
      id: e.id,
      name: e.name,
      kind: e.kind,
      isMe: e.isMe,
      totalReturn: e.totalReturn,
      volatility: annualizedVolatility(daily),
      betaSpy: calculateBeta(alignedSpy.asset, alignedSpy.benchmark),
      sharpe: sharpeRatio(daily, riskFreeRate),
      maxDrawdown: maxDrawdown(daily),
      holdingCount: list.length,
    };
  });

  // Compute pairwise correlations among non-benchmark competitors ("הכי דומים")
  const competitors = activeEntries.filter((e) => e.kind !== "benchmark");
  const similarPairs: SimilarPairRow[] = [];

  for (let i = 0; i < competitors.length; i++) {
    for (let j = i + 1; j < competitors.length; j++) {
      const a = competitors[i];
      const b = competitors[j];
      const mapA = portfolioReturnById.get(a.id);
      const mapB = portfolioReturnById.get(b.id);
      if (!mapA || !mapB) continue;

      const aligned = alignReturnMaps(mapA, mapB);
      const corr = pearsonCorrelation(aligned.asset, aligned.benchmark);
      if (corr === null) continue;

      const setA = symbolSetById.get(a.id) ?? new Set<string>();
      const setB = symbolSetById.get(b.id) ?? new Set<string>();
      const sharedSymbols = [...setA].filter((s) => setB.has(s));

      similarPairs.push({
        idA: a.id,
        nameA: a.name,
        idB: b.id,
        nameB: b.name,
        correlation: corr,
        sharedSymbols,
      });
    }
  }

  similarPairs.sort((a, b) => b.correlation - a.correlation);

  return {
    rows,
    similarPairs: similarPairs.slice(0, 10),
    riskFreeRate,
  };
}
