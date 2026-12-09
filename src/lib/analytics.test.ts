import { describe, expect, it } from "vitest";
import {
  alignReturnMaps,
  annualizedVolatility,
  calculateBeta,
  computeExpectedPortfolioAnalytics,
  effectiveStockCount,
  exposureBreakdown,
  simpleReturnSeries,
} from "./analytics";

describe("effectiveStockCount", () => {
  it("returns 5 for 5 equal 20% holdings", () => {
    expect(effectiveStockCount([20, 20, 20, 20, 20])).toBeCloseTo(5, 8);
  });

  it("returns 1 for a single 100% holding", () => {
    expect(effectiveStockCount([100])).toBeCloseTo(1, 8);
  });

  it("handles unequal weights properly", () => {
    // 50% and 50% -> 1 / (0.25 + 0.25) = 2
    expect(effectiveStockCount([50, 50])).toBeCloseTo(2, 8);
    // 20, 20, 20, 15, 15, 10 -> HHI = 3*0.04 + 2*0.0225 + 0.01 = 0.175 -> 1/0.175 = 5.7142857
    expect(effectiveStockCount([20, 20, 20, 15, 15, 10])).toBeCloseTo(1 / 0.175, 6);
  });
});

describe("simpleReturnSeries & alignReturnMaps", () => {
  it("computes simple daily returns and intersects dates", () => {
    const asset = simpleReturnSeries([
      { date: "2026-01-01", price: 100 },
      { date: "2026-01-02", price: 110 },
      { date: "2026-01-03", price: 99 },
    ]);
    const bench = simpleReturnSeries([
      { date: "2026-01-01", price: 200 },
      { date: "2026-01-02", price: 210 },
      { date: "2026-01-04", price: 220 },
    ]);

    const aligned = alignReturnMaps(asset, bench);
    expect(aligned.dates).toEqual(["2026-01-02"]);
    expect(aligned.asset[0]).toBeCloseTo(0.1, 8);
    expect(aligned.benchmark[0]).toBeCloseTo(0.05, 8);
  });
});

describe("calculateBeta & annualizedVolatility", () => {
  it("returns beta = 2.0 when asset returns are exactly 2x benchmark", () => {
    const bench = [0.01, -0.02, 0.015, -0.005, 0.02, -0.01];
    const asset = bench.map((r) => r * 2);
    expect(calculateBeta(asset, bench)).toBeCloseTo(2.0, 10);
  });

  it("computes sample std dev * sqrt(252)", () => {
    const daily = [0.01, -0.01, 0.01, -0.01];
    // mean = 0, sumSq = 4 * 0.0001 = 0.0004, var = 0.0004 / 3, sd = sqrt(0.0004/3)
    const expected = Math.sqrt(0.0004 / 3) * Math.sqrt(252);
    expect(annualizedVolatility(daily)).toBeCloseTo(expected, 10);
  });
});

describe("exposureBreakdown", () => {
  it("normalizes partial portfolio weights to 100%", () => {
    const res = exposureBreakdown([
      { weight: 20, label: "טכנולוגיה" },
      { weight: 20, label: "טכנולוגיה" },
      { weight: 10, label: "פיננסים" },
    ]);
    expect(res).toEqual([
      { label: "טכנולוגיה", weight: 80 },
      { label: "פיננסים", weight: 20 },
    ]);
  });
});

describe("computeExpectedPortfolioAnalytics", () => {
  it("computes weighted beta, volatility, and exposures across holdings", () => {
    const dates = ["2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04", "2026-01-05"];
    const spyPrices = [100, 102, 101, 104, 103];
    const spy = dates.map((date, i) => ({ date, price: spyPrices[i] }));

    // Stock A moves 1.5x SPY daily returns; Stock B moves 0.5x SPY daily returns
    const spyR = spyPrices.slice(1).map((p, i) => p / spyPrices[i] - 1);
    const buildSeries = (mult: number) => {
      const pts = [{ date: dates[0], price: 100 }];
      let price = 100;
      for (let i = 0; i < spyR.length; i++) {
        price = price * (1 + spyR[i] * mult);
        pts.push({ date: dates[i + 1], price });
      }
      return pts;
    };

    const result = computeExpectedPortfolioAnalytics(
      [
        { symbol: "AAA", weight: 50, sector: "Technology", country: "US", currency: "USD" },
        { symbol: "BBB", weight: 50, sector: "Healthcare", country: "US", currency: "USD" },
      ],
      {
        AAA: buildSeries(1.5),
        BBB: buildSeries(0.5),
      },
      spy,
    );

    // Weighted beta = 0.5 * 1.5 + 0.5 * 0.5 = 1.0
    expect(result.betaSpy).toBeCloseTo(1.0, 6);
    expect(result.effectiveStockCount).toBeCloseTo(2.0, 6);
    expect(result.annualizedVolatility).not.toBeNull();
    expect(result.sectors).toHaveLength(2);
  });
});
