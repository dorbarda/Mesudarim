export type PricedHolding = {
  weight: number;
  entryPrice: number;
  currentPrice: number;
  /** If delisted/acquired, freezes the effective currentPrice at the last closing price (PRD §4.12). */
  frozenPrice?: number | null;
};

/** Single-stock return fraction using adjclose (or frozenPrice when delisted). */
export function holdingReturn(h: Pick<PricedHolding, "entryPrice" | "currentPrice" | "frozenPrice">): number {
  const effectivePrice = h.frozenPrice ?? h.currentPrice;
  return effectivePrice / h.entryPrice - 1;
}

/** Weighted contribution of one holding to the half return (fraction). */
export function holdingContribution(h: PricedHolding): number {
  return (h.weight / 100) * holdingReturn(h);
}

/** weight is in percent. Returns a fraction (0.1 = 10%). */
export function halfReturn(holdings: PricedHolding[]): number {
  return holdings.reduce((sum, h) => sum + holdingContribution(h), 0);
}

export function totalReturn(h1: number, h2: number | null): number {
  return (1 + h1) * (1 + (h2 ?? 0)) - 1;
}

export function ilsAdjustedReturn(
  stockReturn: number,
  currency: "USD" | "ILS" | string,
  usdIlsChange: number,
): number {
  return currency === "USD" ? (1 + stockReturn) * (1 + usdIlsChange) - 1 : stockReturn;
}

const pct2 = (x: number) => Math.round(x * 10000) / 100;

/**
 * Rank 1 = highest total.
 * Tie-breaker (PRD §4.14): if two participants finish with the same total return
 * (to 2 decimal places in percent), lower realized volatility wins.
 * Without volatility (or identical volatility), ties share the same rank (1, 2, 2, 4).
 */
export function rankParticipants<T extends { id: string; total: number; volatility?: number | null }>(
  rows: T[],
): (T & { rank: number })[] {
  const sorted = [...rows].sort((a, b) => {
    const diff = pct2(b.total) - pct2(a.total);
    if (diff !== 0) return diff;
    const va = a.volatility ?? null;
    const vb = b.volatility ?? null;
    if (va !== null && vb !== null && va !== vb) {
      return va - vb; // lower volatility ranks higher
    }
    return b.total - a.total;
  });

  return sorted.map((row) => {
    const first = sorted.findIndex((r) => {
      if (pct2(r.total) !== pct2(row.total)) return false;
      const vr = r.volatility ?? null;
      const vrow = row.volatility ?? null;
      if (vr !== null && vrow !== null) return vr === vrow;
      return true;
    });
    return { ...row, rank: first + 1 };
  });
}
