import "server-only";
import { FACTOR_DEFINITIONS } from "@/lib/analytics";
import { fetchHistoricalPrices, fetchQuotes } from "@/lib/prices";
import { createServerSupabaseClient, isSupabaseConfigured } from "@/lib/supabase/server";

export interface MarketTile {
  symbol: string;
  hebrewName: string;
  price: number | null;
  currency: string;
  dailyChange: number | null; // fraction, OR bps when isBondYield = true
  ytdChange: number | null; // fraction, OR bps when isBondYield = true
  isBondYield: boolean;
}

export interface SectorTile {
  symbol: string;
  hebrewName: string;
  dailyChange: number | null;
  ytdChange: number | null;
}

export interface FactorPerformanceItem {
  key: string;
  label: string;
  formulaLabel: string;
  oneMonthExcess: number | null; // fraction
}

export interface MarketOverviewData {
  indices: MarketTile[];
  sectors: SectorTile[];
  factors: FactorPerformanceItem[];
  fetchedAt: string;
}

const DEFAULT_INDICES = [
  { symbol: "^GSPC", hebrew_name: "S&P 500", display_order: 1 },
  { symbol: "^IXIC", hebrew_name: 'נאסד"ק', display_order: 2 },
  { symbol: "^RUT", hebrew_name: "ראסל 2000", display_order: 3 },
  { symbol: "^TA35.TA", hebrew_name: 'ת"א 35', display_order: 4 },
  { symbol: "^TA125.TA", hebrew_name: 'ת"א 125', display_order: 5 },
  { symbol: "^VIX", hebrew_name: "VIX", display_order: 6 },
  { symbol: "USDILS=X", hebrew_name: "דולר-שקל", display_order: 7 },
  { symbol: "^TNX", hebrew_name: 'אג"ח ארה"ב 10Y', display_order: 8 },
  { symbol: "BTC-USD", hebrew_name: "ביטקוין", display_order: 9 },
  { symbol: "GC=F", hebrew_name: "זהב", display_order: 10 },
  { symbol: "CL=F", hebrew_name: "נפט", display_order: 11 },
];

const DEFAULT_SECTORS = [
  { symbol: "XLK", hebrew_name: "טכנולוגיה", display_order: 1 },
  { symbol: "XLF", hebrew_name: "פיננסים", display_order: 2 },
  { symbol: "XLV", hebrew_name: "בריאות", display_order: 3 },
  { symbol: "XLY", hebrew_name: "צריכה מחזורית", display_order: 4 },
  { symbol: "XLP", hebrew_name: "צריכה בסיסית", display_order: 5 },
  { symbol: "XLE", hebrew_name: "אנרגיה", display_order: 6 },
  { symbol: "XLI", hebrew_name: "תעשייה", display_order: 7 },
  { symbol: "XLC", hebrew_name: "תקשורת", display_order: 8 },
  { symbol: "XLB", hebrew_name: "חומרי גלם", display_order: 9 },
  { symbol: "XLRE", hebrew_name: 'נדל"ן', display_order: 10 },
  { symbol: "XLU", hebrew_name: "תשתיות", display_order: 11 },
];

let marketCache: { fetchedAtMs: number; data: MarketOverviewData } | null = null;
const MARKET_TTL_MS = 15 * 60 * 1000; // 15 minutes (PRD §8)

export async function loadMarketOverview(): Promise<MarketOverviewData> {
  if (marketCache && Date.now() - marketCache.fetchedAtMs < MARKET_TTL_MS) {
    return marketCache.data;
  }

  let indexDefs = DEFAULT_INDICES;
  let sectorDefs = DEFAULT_SECTORS;

  if (isSupabaseConfigured()) {
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      const { data: rows } = await supabase
        .from("market_universe")
        .select("symbol, group_name, hebrew_name, display_order")
        .order("display_order", { ascending: true });

      if (rows && rows.length > 0) {
        const dbIndices = rows.filter((r) => r.group_name === "indices");
        const dbSectors = rows.filter((r) => r.group_name === "sectors");
        if (dbIndices.length > 0) indexDefs = dbIndices;
        if (dbSectors.length > 0) sectorDefs = dbSectors;
      }
    }
  }

  const factorEtfs = ["SPY", "IWM", "IVE", "IVW", "MTUM", "QUAL", "USMV"];
  const allSymbols = [
    ...new Set([
      ...indexDefs.map((i) => i.symbol),
      ...sectorDefs.map((s) => s.symbol),
      ...factorEtfs,
    ]),
  ];

  const { quotes } = await fetchQuotes(allSymbols);

  const now = new Date();
  const ytdStart = new Date(Date.UTC(now.getUTCFullYear() - 1, 11, 24));
  const oneMonthAgo = new Date(now.getTime() - 32 * 24 * 60 * 60 * 1000);
  const yearPrefix = `${now.getUTCFullYear()}-`;

  // Fetch YTD + 1M histories in controlled chunks to stay gentle on Yahoo
  const historyMap = new Map<string, { date: string; close: number; adjClose: number }[]>();
  const chunkSize = 6;
  for (let i = 0; i < allSymbols.length; i += chunkSize) {
    const chunk = allSymbols.slice(i, i + chunkSize);
    const results = await Promise.all(
      chunk.map(async (sym): Promise<[string, { date: string; close: number; adjClose: number }[]]> => {
        try {
          const pts = await fetchHistoricalPrices(sym, ytdStart, now);
          return [sym, pts];
        } catch {
          return [sym, []];
        }
      }),
    );
    for (const [sym, pts] of results) {
      historyMap.set(sym, pts);
    }
  }

  function computeYtdAndDaily(symbol: string, isBondYield: boolean) {
    const q = quotes.get(symbol);
    const pts = historyMap.get(symbol) ?? [];
    const latest = pts[pts.length - 1];
    const prev = pts.length >= 2 ? pts[pts.length - 2] : null;

    // Last close strictly before current calendar year (or earliest available point in year)
    const priorYearPts = pts.filter((p) => !p.date.startsWith(yearPrefix));
    const ytdBase = priorYearPts[priorYearPts.length - 1] ?? pts[0] ?? null;

    const currentPrice = q?.price ?? latest?.close ?? null;

    if (isBondYield) {
      // Treasury yield (^TNX): report daily & YTD moves in basis points (1% = 100 bps)
      const prevClose = prev?.close ?? null;
      const dailyBps =
        currentPrice !== null && prevClose !== null
          ? Math.round((currentPrice - prevClose) * 100)
          : null;
      const ytdBps =
        currentPrice !== null && ytdBase !== null
          ? Math.round((currentPrice - ytdBase.close) * 100)
          : null;
      return { price: currentPrice, dailyChange: dailyBps, ytdChange: ytdBps };
    }

    const dailyChange =
      q?.dailyChange ??
      (latest && prev && prev.adjClose > 0 ? latest.adjClose / prev.adjClose - 1 : null);

    let ytdChange: number | null = null;
    if (ytdBase && ytdBase.adjClose > 0 && latest) {
      let currAdj = latest.adjClose;
      if (q?.price && latest.close > 0) {
        currAdj = latest.adjClose * (q.price / latest.close);
      }
      ytdChange = currAdj / ytdBase.adjClose - 1;
    }

    return { price: currentPrice, dailyChange, ytdChange };
  }

  function computeOneMonthReturn(symbol: string): number | null {
    const pts = historyMap.get(symbol) ?? [];
    if (pts.length < 2) return null;
    const cutoff = oneMonthAgo.toISOString().slice(0, 10);
    let base = pts[0];
    for (const pt of pts) {
      if (pt.date <= cutoff) base = pt;
      else break;
    }
    const latest = pts[pts.length - 1];
    if (!base || base.adjClose <= 0) return null;
    return latest.adjClose / base.adjClose - 1;
  }

  const indices: MarketTile[] = indexDefs.map((def) => {
    const isBondYield = def.symbol === "^TNX";
    const { price, dailyChange, ytdChange } = computeYtdAndDaily(def.symbol, isBondYield);
    return {
      symbol: def.symbol,
      hebrewName: def.hebrew_name,
      price,
      currency: quotes.get(def.symbol)?.currency ?? (def.symbol.endsWith(".TA") ? "ILS" : "USD"),
      dailyChange,
      ytdChange,
      isBondYield,
    };
  });

  const sectors: SectorTile[] = sectorDefs.map((def) => {
    const { dailyChange, ytdChange } = computeYtdAndDaily(def.symbol, false);
    return {
      symbol: def.symbol,
      hebrewName: def.hebrew_name,
      dailyChange,
      ytdChange,
    };
  });

  const etf1m = new Map<string, number | null>();
  for (const sym of factorEtfs) {
    etf1m.set(sym, computeOneMonthReturn(sym));
  }

  const factors: FactorPerformanceItem[] = FACTOR_DEFINITIONS.map((def) => {
    const rLong = etf1m.get(def.longSymbol) ?? null;
    const rShort = def.shortSymbol ? (etf1m.get(def.shortSymbol) ?? null) : 0;
    const excess =
      rLong !== null && rShort !== null ? rLong - rShort : null;
    return {
      key: def.key,
      label: def.label,
      formulaLabel: def.formulaLabel,
      oneMonthExcess: excess,
    };
  });

  const data: MarketOverviewData = {
    indices,
    sectors,
    factors,
    fetchedAt: new Date().toISOString(),
  };

  marketCache = { fetchedAtMs: Date.now(), data };
  return data;
}
