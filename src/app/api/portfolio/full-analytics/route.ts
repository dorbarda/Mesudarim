import { NextResponse, type NextRequest } from "next/server";
import {
  computeFullPortfolioAnalytics,
  FACTOR_ETFS,
  type DatePrice,
  type HoldingMetadataInput,
} from "@/lib/analytics";
import { fetchHistoricalPrices, fetchInstrumentMetadata, fetchQuote } from "@/lib/prices";
import { createServerSupabaseClient, isSupabaseConfigured } from "@/lib/supabase/server";

const historyCache = new Map<string, { fetchedAt: number; points: DatePrice[] }>();
const HISTORY_TTL_MS = 60 * 60 * 1000;
let rfCache: { fetchedAt: number; rate: number } | null = null;

async function getCachedHistory(symbol: string): Promise<DatePrice[]> {
  const hit = historyCache.get(symbol);
  if (hit && Date.now() - hit.fetchedAt < HISTORY_TTL_MS) {
    return hit.points;
  }

  const now = new Date();
  const oneYearAgo = new Date(now);
  oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);

  try {
    const raw = await fetchHistoricalPrices(symbol, oneYearAgo, now);
    const points: DatePrice[] = raw.map((r) => ({ date: r.date, price: r.adjClose }));
    if (points.length > 0) {
      historyCache.set(symbol, { fetchedAt: Date.now(), points });
    }
    return points;
  } catch {
    return [];
  }
}

async function getRiskFreeRate(): Promise<number> {
  if (rfCache && Date.now() - rfCache.fetchedAt < HISTORY_TTL_MS) {
    return rfCache.rate;
  }
  try {
    const q = await fetchQuote("^IRX");
    if (q && q.price > 0 && q.price < 20) {
      const rate = q.price / 100;
      rfCache = { fetchedAt: Date.now(), rate };
      return rate;
    }
  } catch {
    // Fall back to default
  }
  return 0.043;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      mode?: "expected" | "realized";
      participantId?: string;
      holdings?: HoldingMetadataInput[];
    };

    const mode = body.mode === "realized" ? "realized" : "expected";
    const rawHoldings = Array.isArray(body.holdings) ? body.holdings : [];
    const holdings = rawHoldings
      .filter((h) => h && typeof h.symbol === "string" && Number(h.weight) > 0)
      .slice(0, 15)
      .map((h) => ({
        symbol: h.symbol.trim().toUpperCase(),
        weight: Number(h.weight),
        sector: h.sector ?? null,
        country: h.country ?? null,
        currency: h.currency ?? null,
      }));

    if (holdings.length === 0) {
      return NextResponse.json({
        analytics: null,
        realizedDaysAvailable: 0,
      });
    }

    // Load realized daily returns from daily_snapshots if participantId provided
    let realizedReturnMap: Map<string, number> | undefined;
    let realizedDaysAvailable = 0;

    if (body.participantId && isSupabaseConfigured()) {
      const supabase = await createServerSupabaseClient();
      if (supabase) {
        const { data: snaps } = await supabase
          .from("daily_snapshots")
          .select("snapshot_date, total_return")
          .eq("participant_id", body.participantId)
          .order("snapshot_date", { ascending: true });

        if (snaps && snaps.length >= 2) {
          const map = new Map<string, number>();
          for (let i = 1; i < snaps.length; i++) {
            const prevWealth = 1 + Number(snaps[i - 1].total_return);
            const currWealth = 1 + Number(snaps[i].total_return);
            if (prevWealth > 0) {
              map.set(snaps[i].snapshot_date, currWealth / prevWealth - 1);
            }
          }
          realizedDaysAvailable = map.size;
          if (mode === "realized" && map.size >= 30) {
            realizedReturnMap = map;
          }
        }
      }
    }

    const enrichedHoldings = await Promise.all(
      holdings.map(async (h) => {
        if (h.sector && h.country && h.currency) return h;
        const meta = await fetchInstrumentMetadata(h.symbol).catch(() => null);
        return {
          ...h,
          sector: h.sector ?? meta?.sector ?? null,
          country: h.country ?? meta?.country ?? null,
          currency: h.currency ?? meta?.currency ?? null,
        };
      }),
    );

    const hasTase = enrichedHoldings.some((h) => h.symbol.endsWith(".TA"));
    const symbolsToFetch = [
      ...new Set([
        ...enrichedHoldings.map((h) => h.symbol),
        ...FACTOR_ETFS,
        ...(hasTase ? ["^TA125.TA"] : []),
      ]),
    ];

    const [riskFreeRate, ...historyEntries] = await Promise.all([
      getRiskFreeRate(),
      ...symbolsToFetch.map(async (sym) => [sym, await getCachedHistory(sym)] as const),
    ]);

    const histories = Object.fromEntries(historyEntries);
    const etfHistories: Record<string, DatePrice[]> = {};
    for (const sym of FACTOR_ETFS) {
      etfHistories[sym] = histories[sym] ?? [];
    }

    const analytics = computeFullPortfolioAnalytics({
      mode: mode === "realized" && realizedReturnMap ? "realized" : "expected",
      holdings: enrichedHoldings,
      priceHistories: histories,
      etfHistories,
      ta125History: hasTase ? histories["^TA125.TA"] : undefined,
      realizedPortfolioReturns: realizedReturnMap,
      riskFreeRate,
    });

    return NextResponse.json({ analytics, realizedDaysAvailable });
  } catch {
    return NextResponse.json(
      { error: "לא הצלחנו לחשב את הניתוח המלא כרגע" },
      { status: 500 },
    );
  }
}
