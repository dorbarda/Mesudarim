import { NextResponse, type NextRequest } from "next/server";
import {
  computeExpectedPortfolioAnalytics,
  type DatePrice,
  type HoldingMetadataInput,
} from "@/lib/analytics";
import { fetchHistoricalPrices, fetchInstrumentMetadata } from "@/lib/prices";

const historyCache = new Map<string, { fetchedAt: number; points: DatePrice[] }>();
const HISTORY_TTL_MS = 60 * 60 * 1000; // 1 hour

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

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      holdings?: HoldingMetadataInput[];
    };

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
        analytics: computeExpectedPortfolioAnalytics([], {}, []),
        enrichedHoldings: [],
      });
    }

    // Enrich missing sector/country metadata when possible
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
        "SPY",
        ...(hasTase ? ["^TA125.TA"] : []),
      ]),
    ];

    const entries = await Promise.all(
      symbolsToFetch.map(async (sym) => [sym, await getCachedHistory(sym)] as const),
    );
    const histories = Object.fromEntries(entries);

    const analytics = computeExpectedPortfolioAnalytics(
      enrichedHoldings,
      histories,
      histories["SPY"] ?? [],
      hasTase ? histories["^TA125.TA"] : undefined,
    );

    return NextResponse.json({ analytics, enrichedHoldings });
  } catch {
    return NextResponse.json(
      { error: "לא הצלחנו לחשב את הניתוח כרגע" },
      { status: 500 },
    );
  }
}
