import { ilsAdjustedReturn } from "@/lib/scoring";
import type { Holding } from "@/lib/rules";
import type { TradeDiffItem } from "@/lib/supabase/types";
import type {
  CompetitionDelisting,
  CompetitionInstrument,
  CompetitionPricePoint,
} from "@/lib/competition";

export interface RebalanceSnapshot {
  effectiveDate: string; // YYYY-MM-DD (weights take effect at this date's close -> applied to dates strictly > effectiveDate)
  holdings: Holding[];
  note?: string;
}

export interface ActiveTraderNavResult {
  nav: number; // starts at 100
  totalReturn: number | null;
  h1Return: number | null;
  h2Return: number | null;
  ilsReturn: number | null;
  dailyChange: number | null;
  dailySeries: { date: string; nav: number; totalReturn: number }[];
}

const round2 = (x: number) => Math.round(x * 100) / 100;

/**
 * Computes institutional one-way turnover (%) and structured trade diff between two portfolios.
 * One-way turnover = 0.5 * sum(|w_new - w_old|).
 */
export function computeTradeDiff(
  prevHoldings: Holding[],
  nextHoldings: Holding[],
): { diff: TradeDiffItem[]; turnover: number } {
  const prevMap = new Map<string, number>();
  for (const h of prevHoldings) {
    prevMap.set(h.symbol.trim().toUpperCase(), round2(h.weight));
  }
  const nextMap = new Map<string, number>();
  for (const h of nextHoldings) {
    nextMap.set(h.symbol.trim().toUpperCase(), round2(h.weight));
  }

  const allSymbols = new Set<string>([...prevMap.keys(), ...nextMap.keys()]);
  const diff: TradeDiffItem[] = [];
  let absSum = 0;

  for (const symbol of allSymbols) {
    const prevWeight = prevMap.get(symbol) ?? 0;
    const newWeight = nextMap.get(symbol) ?? 0;
    const delta = round2(newWeight - prevWeight);
    absSum += Math.abs(delta);

    if (Math.abs(delta) < 0.005) continue;

    let action: TradeDiffItem["action"];
    if (prevWeight === 0 && newWeight > 0) action = "buy";
    else if (prevWeight > 0 && newWeight === 0) action = "sell";
    else if (delta > 0) action = "increase";
    else action = "decrease";

    diff.push({ symbol, action, prevWeight, newWeight });
  }

  // Sort buys/increases first, then decreases/sells
  const order: Record<TradeDiffItem["action"], number> = {
    buy: 0,
    increase: 1,
    decrease: 2,
    sell: 3,
  };
  diff.sort((a, b) => order[a.action] - order[b.action] || a.symbol.localeCompare(b.symbol));

  return {
    diff,
    turnover: round2(absSum / 2),
  };
}

/**
 * Resolves the effective close date (YYYY-MM-DD in Israel time) for a daily rebalance.
 * Before 22:00 Israel time -> takes effect at TODAY's close (applied starting tomorrow).
 * At/after 22:00 Israel time -> takes effect at NEXT calendar day's close (no look-ahead).
 */
export function resolveEffectiveDateIL(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const year = Number(get("year"));
  const month = Number(get("month"));
  const day = Number(get("day"));
  const hour = Number(get("hour"));

  const d = new Date(Date.UTC(year, month - 1, day));
  if (hour >= 22) {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return d.toISOString().slice(0, 10);
}

function effectiveAdj(pt: CompetitionPricePoint): number {
  return pt.manualPrice ?? pt.adjClose;
}

/**
 * Computes exact close-to-close compounded Time-Weighted Return (NAV starting at 100)
 * for an active daily trader ("סטף הסוחר היומי").
 *
 * Strictly zero look-ahead:
 * On trading date t, we apply the most recent rebalance with effectiveDate < t.
 * Each holding's daily return on date t uses adjClose(t) / adjClose(prev_available_date) - 1
 * (respecting manualPrice and delisting freeze).
 */
export function computeActiveTraderNav(input: {
  rebalances: RebalanceSnapshot[];
  h1EntryDate: string;
  h2EntryDate?: string | null;
  pricesBySymbol: Record<string, CompetitionPricePoint[]>;
  instruments: Record<string, CompetitionInstrument>;
  delistings?: Record<string, CompetitionDelisting>;
}): ActiveTraderNavResult {
  const sortedRebalances = [...input.rebalances]
    .filter((r) => r.holdings.length > 0)
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));

  if (sortedRebalances.length === 0) {
    return {
      nav: 100,
      totalReturn: null,
      h1Return: null,
      h2Return: null,
      ilsReturn: null,
      dailyChange: null,
      dailySeries: [],
    };
  }

  // Collect every price date strictly after h1EntryDate across held symbols
  const heldSymbols = new Set<string>();
  for (const reb of sortedRebalances) {
    for (const h of reb.holdings) heldSymbols.add(h.symbol.toUpperCase());
  }

  // Build symbol -> map(date -> effectiveAdj) & sorted dates
  const priceMaps = new Map<string, Map<string, number>>();
  const allTradingDates = new Set<string>();

  for (const sym of [...heldSymbols, "USDILS=X"]) {
    const pts = input.pricesBySymbol[sym] ?? [];
    const m = new Map<string, number>();
    for (const pt of pts) {
      m.set(pt.date, effectiveAdj(pt));
      if (sym !== "USDILS=X" && pt.date > input.h1EntryDate) {
        allTradingDates.add(pt.date);
      }
    }
    priceMaps.set(sym, m);
  }

  const sortedDates = [...allTradingDates].sort();
  if (sortedDates.length === 0) {
    return {
      nav: 100,
      totalReturn: 0,
      h1Return: 0,
      h2Return: null,
      ilsReturn: 0,
      dailyChange: 0,
      dailySeries: [],
    };
  }

  // Track last known price per symbol as we march forward chronologically (starts on/before h1EntryDate)
  const lastPrice = new Map<string, number>();
  for (const sym of [...heldSymbols, "USDILS=X"]) {
    const pts = input.pricesBySymbol[sym] ?? [];
    let seed: number | null = null;
    for (const pt of pts) {
      if (pt.date <= input.h1EntryDate) {
        seed = effectiveAdj(pt);
      } else {
        break;
      }
    }
    if (seed !== null) lastPrice.set(sym, seed);
  }

  let nav = 100;
  let navIls = 100;
  let navAtH2Start: number | null = null;
  let lastDayReturn: number | null = null;
  const dailySeries: { date: string; nav: number; totalReturn: number }[] = [];

  for (const date of sortedDates) {
    // Capture H1 closing NAV right before crossing into H2 dates
    if (input.h2EntryDate && date > input.h2EntryDate && navAtH2Start === null) {
      navAtH2Start = nav;
    }

    // Active portfolio for this date: latest rebalance with effectiveDate < date
    let activeRebalance: RebalanceSnapshot | null = null;
    for (const reb of sortedRebalances) {
      if (reb.effectiveDate < date) {
        activeRebalance = reb;
      } else {
        break;
      }
    }

    // FX daily change for ILS return
    const prevFx = lastPrice.get("USDILS=X");
    const currFx = priceMaps.get("USDILS=X")?.get(date);
    const fxChange =
      prevFx && currFx && prevFx > 0 ? currFx / prevFx - 1 : 0;
    if (currFx && currFx > 0) lastPrice.set("USDILS=X", currFx);

    if (activeRebalance) {
      let dayRet = 0;
      let dayIlsRet = 0;

      for (const h of activeRebalance.holdings) {
        const sym = h.symbol.toUpperCase();
        const delist = input.delistings?.[sym];
        const prev = lastPrice.get(sym);
        const currRaw = priceMaps.get(sym)?.get(date);

        let stockDayRet = 0;
        if (delist && date > delist.freezeDate) {
          stockDayRet = 0; // Frozen after delisting date
        } else if (delist && date === delist.freezeDate && prev && prev > 0) {
          stockDayRet = delist.lastPrice / prev - 1;
        } else if (currRaw && currRaw > 0 && prev && prev > 0) {
          stockDayRet = currRaw / prev - 1;
        }

        const w = h.weight / 100;
        dayRet += w * stockDayRet;

        const currency =
          input.instruments[sym]?.currency ?? (sym.endsWith(".TA") ? "ILA" : "USD");
        const ilsStockRet = ilsAdjustedReturn(
          stockDayRet,
          currency === "ILA" || currency === "ILS" ? "ILS" : "USD",
          fxChange,
        );
        dayIlsRet += w * ilsStockRet;
      }

      nav *= 1 + dayRet;
      navIls *= 1 + dayIlsRet;
      lastDayReturn = dayRet;
    }

    // Always advance lastPrice for ALL symbols on this date so newly bought stocks
    // start from their exact close on the rebalance date (zero look-ahead / stale price).
    for (const sym of heldSymbols) {
      const delist = input.delistings?.[sym];
      if (delist && date >= delist.freezeDate) {
        lastPrice.set(sym, delist.lastPrice);
      } else {
        const currRaw = priceMaps.get(sym)?.get(date);
        if (currRaw && currRaw > 0) lastPrice.set(sym, currRaw);
      }
    }

    dailySeries.push({
      date,
      nav,
      totalReturn: nav / 100 - 1,
    });
  }

  const totalRet = nav / 100 - 1;
  const ilsRet = navIls / 100 - 1;
  const h1Ret = navAtH2Start !== null ? navAtH2Start / 100 - 1 : totalRet;
  const h2Ret =
    navAtH2Start !== null && navAtH2Start > 0 ? nav / navAtH2Start - 1 : null;

  return {
    nav,
    totalReturn: totalRet,
    h1Return: h1Ret,
    h2Return: h2Ret,
    ilsReturn: ilsRet,
    dailyChange: lastDayReturn,
    dailySeries,
  };
}
