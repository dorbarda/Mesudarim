import { describe, expect, it } from "vitest";
import { computeLeaderboard, type EvaluationContext } from "./competition";

const baseCtx: EvaluationContext = {
  h1EntryDate: "2026-12-31",
  instruments: {
    NVDA: { symbol: "NVDA", name: "NVIDIA", exchange: "NASDAQ", currency: "USD", country: "US" },
    "TEVA.TA": { symbol: "TEVA.TA", name: "Teva", exchange: "TLV", currency: "ILA", country: "IL" },
    DELIST: { symbol: "DELIST", name: "Acquired Corp", exchange: "NYSE", currency: "USD", country: "US" },
    SPY: { symbol: "SPY", name: "S&P 500 ETF", exchange: "NYSEARCA", currency: "USD", country: "US" },
  },
  pricesBySymbol: {
    NVDA: [
      { date: "2026-12-31", close: 100, adjClose: 100 },
      { date: "2027-01-05", close: 120, adjClose: 120 },
      { date: "2027-01-06", close: 130, adjClose: 130 },
    ],
    "TEVA.TA": [
      { date: "2026-12-31", close: 1000, adjClose: 1000 },
      { date: "2027-01-05", close: 1100, adjClose: 1100 },
      { date: "2027-01-06", close: 1100, adjClose: 1100, manualPrice: 1200 }, // manual override
    ],
    DELIST: [
      { date: "2026-12-31", close: 50, adjClose: 50 },
      { date: "2027-01-06", close: 1, adjClose: 1 },
    ],
    SPY: [
      { date: "2026-12-31", close: 500, adjClose: 500 },
      { date: "2027-01-06", close: 550, adjClose: 550 },
    ],
    "USDILS=X": [
      { date: "2026-12-31", close: 3.5, adjClose: 3.5 },
      { date: "2027-01-06", close: 3.85, adjClose: 3.85 }, // +10% USD/ILS
    ],
  },
  delistings: {
    DELIST: { symbol: "DELIST", freezeDate: "2027-01-03", lastPrice: 60 }, // frozen at +20%
  },
};

describe("computeLeaderboard", () => {
  it("computes contributions summing to portfolio return, honors manual_price and delisting freeze", () => {
    const { entries, allStocks, highlights } = computeLeaderboard(
      [
        {
          id: "dor",
          name: "דור",
          kind: "human",
          h1Status: "locked",
          previousRank: 2,
          h1Holdings: [
            { symbol: "NVDA", weight: 50 }, // +30% -> contrib +15%
            { symbol: "TEVA.TA", weight: 30 }, // manual 1200/1000 = +20% -> contrib +6%
            { symbol: "DELIST", weight: 20 }, // frozen 60/50 = +20% -> contrib +4%
          ],
        },
        {
          id: "spy",
          name: "SPY",
          kind: "benchmark",
          h1Status: "locked",
          h1Holdings: [{ symbol: "SPY", weight: 100 }], // +10%
        },
      ],
      baseCtx,
    );

    const dor = entries.find((e) => e.id === "dor")!;
    const spy = entries.find((e) => e.id === "spy")!;

    // Total return = 0.15 + 0.06 + 0.04 = 0.25 (+25.00%)
    expect(dor.totalReturn).toBeCloseTo(0.25, 8);
    expect(dor.rank).toBe(1);
    expect(dor.rankDelta).toBe(1); // moved up from 2 -> 1

    // Sum of contributions equals portfolio H1 return
    const contribSum = dor.h1Holdings.reduce((a, h) => a + (h.contribution ?? 0), 0);
    expect(contribSum).toBeCloseTo(dor.h1Return!, 10);

    // Benchmark is unranked and does not steal rank 1
    expect(spy.rank).toBeNull();
    expect(spy.totalReturn).toBeCloseTo(0.1, 8);

    // ILS return compounds +10% FX on USD holdings only (NVDA +30% -> +43%, DELIST +20% -> +32%, TEVA stays +20%)
    const expectedIls = 0.5 * (1.3 * 1.1 - 1) + 0.3 * 0.2 + 0.2 * (1.2 * 1.1 - 1);
    expect(dor.ilsReturn).toBeCloseTo(expectedIls, 8);

    // All stocks excludes benchmark-only SPY and tracks markets cleanly
    expect(allStocks.map((s) => s.symbol)).toEqual(["NVDA", "TEVA.TA", "DELIST"]);
    expect(allStocks.find((s) => s.symbol === "TEVA.TA")?.market).toBe("IL");
    expect(highlights.bestStock?.symbol).toBe("NVDA");
  });
});
