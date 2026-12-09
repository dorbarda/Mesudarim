import { describe, expect, it } from "vitest";
import {
  alignReturnMaps,
  annualizedVolatility,
  buildFactorReturnSeries,
  calculateBeta,
  computeExpectedPortfolioAnalytics,
  computeRiskContributions,
  effectiveStockCount,
  exposureBreakdown,
  maxDrawdown,
  pearsonCorrelation,
  runFactorRegression,
  sharpeRatio,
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
    expect(effectiveStockCount([50, 50])).toBeCloseTo(2, 8);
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
    const expected = Math.sqrt(0.0004 / 3) * Math.sqrt(252);
    expect(annualizedVolatility(daily)).toBeCloseTo(expected, 10);
  });
});

describe("maxDrawdown, sharpeRatio, and pearsonCorrelation", () => {
  it("computes exact peak-to-trough max drawdown", () => {
    // 1.0 -> 1.2 (+20%) -> 0.9 (-25% from peak) -> 1.08
    expect(maxDrawdown([0.2, -0.25, 0.2])).toBeCloseTo(-0.25, 10);
  });

  it("computes positive Sharpe when annualized return exceeds risk-free rate", () => {
    const daily = Array.from({ length: 40 }, (_, i) => (i % 2 === 0 ? 0.004 : -0.001));
    const s = sharpeRatio(daily, 0.04);
    expect(s).not.toBeNull();
    expect(s!).toBeGreaterThan(1);
  });

  it("computes Pearson correlation +1 and -1 cleanly", () => {
    const a = [0.01, -0.02, 0.03, -0.01, 0.02];
    expect(pearsonCorrelation(a, a)).toBeCloseTo(1, 10);
    expect(
      pearsonCorrelation(
        a,
        a.map((x) => -x),
      ),
    ).toBeCloseTo(-1, 10);
  });
});

describe("computeRiskContributions", () => {
  it("decomposes total variance so risk shares sum to 100% and higher-vol stock contributes more", () => {
    const dates = ["2026-01-02", "2026-01-03", "2026-01-04", "2026-01-05", "2026-01-06"];
    const lowVol = new Map(dates.map((d, i) => [d, i % 2 === 0 ? 0.005 : -0.005]));
    const highVol = new Map(dates.map((d, i) => [d, i % 2 === 0 ? 0.025 : -0.025]));

    const rc = computeRiskContributions(
      [
        { symbol: "LOW", weight: 50 },
        { symbol: "HIGH", weight: 50 },
      ],
      new Map([
        ["LOW", lowVol],
        ["HIGH", highVol],
      ]),
    );

    const sum = rc.reduce((a, r) => a + r.riskShare, 0);
    expect(sum).toBeCloseTo(100, 1);
    expect(rc[0].symbol).toBe("HIGH");
    expect(rc[0].riskShare).toBeGreaterThan(80);
  });
});

describe("runFactorRegression", () => {
  it("recovers exact factor betas, alpha, and R^2 = 1 on synthetic linear model", () => {
    // Generate 60 days of orthogonal-ish ETF price histories
    const n = 60;
    const makePrices = (fn: (i: number) => number) => {
      const pts = [{ date: "2026-01-01", price: 100 }];
      let p = 100;
      for (let i = 1; i <= n; i++) {
        const d = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
        p = p * (1 + fn(i));
        pts.push({ date: d, price: p });
      }
      return pts;
    };

    const etfHistories = {
      SPY: makePrices((i) => 0.01 * Math.sin(i * 0.7)),
      IWM: makePrices((i) => 0.01 * Math.sin(i * 0.7) + 0.008 * Math.cos(i * 1.1)),
      IVE: makePrices((i) => 0.009 * Math.sin(i * 0.5 + 1)),
      IVW: makePrices((i) => 0.009 * Math.sin(i * 0.5 + 1) - 0.007 * Math.sin(i * 1.7)),
      MTUM: makePrices((i) => 0.01 * Math.sin(i * 0.7) + 0.006 * Math.cos(i * 2.3)),
      QUAL: makePrices((i) => 0.01 * Math.sin(i * 0.7) + 0.005 * Math.sin(i * 2.9)),
      USMV: makePrices((i) => 0.01 * Math.sin(i * 0.7) + 0.004 * Math.cos(i * 3.1)),
    };

    const factors = buildFactorReturnSeries(etfHistories);
    const portfolio = new Map<string, number>();
    const dailyAlpha = 0.0002; // ~5.04% annualized

    for (const date of factors.market.keys()) {
      const r =
        dailyAlpha +
        1.2 * factors.market.get(date)! +
        0.5 * factors.size.get(date)! -
        0.3 * factors.value.get(date)! +
        0.4 * factors.momentum.get(date)! +
        0.1 * factors.quality.get(date)! -
        0.2 * factors.lowVol.get(date)!;
      portfolio.set(date, r);
    }

    const reg = runFactorRegression(portfolio, factors);
    expect(reg).not.toBeNull();
    expect(reg!.rSquared).toBeCloseTo(1, 6);
    expect(reg!.lowR2Warning).toBe(false);
    expect(reg!.alphaAnnualized).toBeCloseTo(dailyAlpha * 252, 5);

    const byKey = Object.fromEntries(reg!.loadings.map((l) => [l.key, l.beta]));
    expect(byKey.market).toBeCloseTo(1.2, 5);
    expect(byKey.size).toBeCloseTo(0.5, 5);
    expect(byKey.value).toBeCloseTo(-0.3, 5);
    expect(byKey.momentum).toBeCloseTo(0.4, 5);
    expect(byKey.quality).toBeCloseTo(0.1, 5);
    expect(byKey.lowVol).toBeCloseTo(-0.2, 5);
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

    expect(result.betaSpy).toBeCloseTo(1.0, 6);
    expect(result.effectiveStockCount).toBeCloseTo(2.0, 6);
    expect(result.annualizedVolatility).not.toBeNull();
    expect(result.sectors).toHaveLength(2);
  });
});
