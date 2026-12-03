export type PricedHolding = { weight: number; entryPrice: number; currentPrice: number };

/** weight is in percent. Returns a fraction (0.1 = 10%). */
export function halfReturn(holdings: PricedHolding[]): number {
  return holdings.reduce(
    (sum, h) => sum + (h.weight / 100) * (h.currentPrice / h.entryPrice - 1),
    0,
  );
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

/** Rank 1 = highest total. Ties share the rank (competition ranking: 1,2,2,4). */
export function rankParticipants<T extends { id: string; total: number }>(
  rows: T[],
): (T & { rank: number })[] {
  const sorted = [...rows].sort((a, b) => b.total - a.total);
  return sorted.map((row) => {
    const first = sorted.findIndex((r) => r.total === row.total);
    return { ...row, rank: first + 1 };
  });
}
