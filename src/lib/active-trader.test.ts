import { describe, expect, it } from "vitest";
import {
  computeActiveTraderNav,
  computeTradeDiff,
  resolveEffectiveDateIL,
} from "./active-trader";

describe("computeTradeDiff", () => {
  it("calculates buys, sells, weight shifts, and exact one-way turnover", () => {
    const { diff, turnover } = computeTradeDiff(
      [
        { symbol: "AAPL", weight: 20 },
        { symbol: "NVDA", weight: 20 },
        { symbol: "MSFT", weight: 20 },
        { symbol: "GOOGL", weight: 20 },
        { symbol: "META", weight: 20 },
      ],
      [
        { symbol: "AAPL", weight: 15 }, // -5
        { symbol: "NVDA", weight: 20 }, // 0
        { symbol: "MSFT", weight: 20 }, // 0
        { symbol: "GOOGL", weight: 20 }, // 0
        { symbol: "TSLA", weight: 15 }, // +15
        { symbol: "AMD", weight: 10 }, // +10
      ],
    );

    // Outflows: META (-20) + AAPL (-5) = 25%. Inflows: TSLA (+15) + AMD (+10) = 25%.
    // One-way turnover = 25%
    expect(turnover).toBe(25);
    expect(diff.map((d) => `${d.action}:${d.symbol}`)).toEqual([
      "buy:AMD",
      "buy:TSLA",
      "decrease:AAPL",
      "sell:META",
    ]);
  });

  it("returns 0 turnover when holdings are unchanged", () => {
    const h = [{ symbol: "NVDA", weight: 100 }];
    expect(computeTradeDiff(h, h)).toEqual({ diff: [], turnover: 0 });
  });
});

describe("resolveEffectiveDateIL", () => {
  it("uses same calendar date before 22:00 Israel time and next day at/after 22:00", () => {
    // Dec 2026 Israel is UTC+2: 19:59Z = 21:59 IL; 20:00Z = 22:00 IL
    expect(resolveEffectiveDateIL(new Date("2026-12-15T19:59:00Z"))).toBe("2026-12-15");
    expect(resolveEffectiveDateIL(new Date("2026-12-15T20:00:00Z"))).toBe("2026-12-16");
  });
});

describe("computeActiveTraderNav", () => {
  it("compounds close-to-close NAV accurately across daily rebalances with zero look-ahead", () => {
    const result = computeActiveTraderNav({
      h1EntryDate: "2026-12-31",
      rebalances: [
        {
          effectiveDate: "2026-12-31",
          holdings: [{ symbol: "AAA", weight: 100 }], // held on Jan 2
        },
        {
          effectiveDate: "2027-01-02",
          holdings: [{ symbol: "BBB", weight: 100 }], // takes effect at Jan 2 close -> held on Jan 3
        },
      ],
      instruments: {
        AAA: { symbol: "AAA", name: "A", exchange: "NASDAQ", currency: "USD" },
        BBB: { symbol: "BBB", name: "B", exchange: "NASDAQ", currency: "USD" },
      },
      pricesBySymbol: {
        AAA: [
          { date: "2026-12-31", close: 100, adjClose: 100 },
          { date: "2027-01-02", close: 110, adjClose: 110 }, // +10% while held
          { date: "2027-01-03", close: 50, adjClose: 50 }, // crashes AFTER sold -> must not hurt NAV!
        ],
        BBB: [
          { date: "2026-12-31", close: 100, adjClose: 100 },
          { date: "2027-01-02", close: 100, adjClose: 100 },
          { date: "2027-01-03", close: 120, adjClose: 120 }, // +20% while held
        ],
      },
    });

    // Day 1 (Jan 2): +10% -> NAV = 110
    // Day 2 (Jan 3): +20% -> NAV = 132 -> totalReturn = +32%
    expect(result.nav).toBeCloseTo(132, 6);
    expect(result.totalReturn).toBeCloseTo(0.32, 6);
    expect(result.dailyChange).toBeCloseTo(0.2, 6);
  });

  it("splits H1 and H2 cleanly so (1 + H1) * (1 + H2) - 1 = totalReturn", () => {
    const result = computeActiveTraderNav({
      h1EntryDate: "2026-12-31",
      h2EntryDate: "2027-06-30",
      rebalances: [
        {
          effectiveDate: "2026-12-31",
          holdings: [{ symbol: "AAA", weight: 100 }],
        },
      ],
      instruments: {
        AAA: { symbol: "AAA", name: "A", exchange: "NASDAQ", currency: "USD" },
      },
      pricesBySymbol: {
        AAA: [
          { date: "2026-12-31", close: 100, adjClose: 100 },
          { date: "2027-06-30", close: 120, adjClose: 120 }, // H1 = +20%
          { date: "2027-07-05", close: 108, adjClose: 108 }, // H2 = -10% (108/120 - 1)
        ],
      },
    });

    expect(result.h1Return).toBeCloseTo(0.2, 6);
    expect(result.h2Return).toBeCloseTo(-0.1, 6);
    expect(result.totalReturn).toBeCloseTo(1.2 * 0.9 - 1, 6);
  });

  it("does not inherit pre-purchase rally when rotating into a stock mid-year", () => {
    const result = computeActiveTraderNav({
      h1EntryDate: "2026-12-31",
      rebalances: [
        {
          effectiveDate: "2026-12-31",
          holdings: [{ symbol: "AAA", weight: 100 }],
        },
        {
          effectiveDate: "2027-01-02",
          holdings: [{ symbol: "BBB", weight: 100 }], // bought AFTER BBB jumped 100->150
        },
      ],
      instruments: {
        AAA: { symbol: "AAA", name: "A", exchange: "NASDAQ", currency: "USD" },
        BBB: { symbol: "BBB", name: "B", exchange: "NASDAQ", currency: "USD" },
      },
      pricesBySymbol: {
        AAA: [
          { date: "2026-12-31", close: 100, adjClose: 100 },
          { date: "2027-01-02", close: 100, adjClose: 100 }, // 0% while held
          { date: "2027-01-03", close: 100, adjClose: 100 },
        ],
        BBB: [
          { date: "2026-12-31", close: 100, adjClose: 100 },
          { date: "2027-01-02", close: 150, adjClose: 150 }, // +50% BEFORE bought -> must NOT count!
          { date: "2027-01-03", close: 165, adjClose: 165 }, // +10% AFTER bought (165/150 - 1)
        ],
      },
    });

    expect(result.nav).toBeCloseTo(110, 6);
    expect(result.totalReturn).toBeCloseTo(0.1, 6);
    expect(result.dailyChange).toBeCloseTo(0.1, 6);
  });
});
