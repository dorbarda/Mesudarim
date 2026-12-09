import { describe, expect, it } from "vitest";
import {
  halfReturn,
  holdingReturn,
  ilsAdjustedReturn,
  rankParticipants,
  totalReturn,
} from "./scoring";

const pct2 = (x: number) => Math.round(x * 10000) / 100;
const mk = (rows: [number, number, number][]) =>
  rows.map(([weight, entryPrice, currentPrice]) => ({ weight, entryPrice, currentPrice }));

describe("totalReturn", () => {
  it("Barda 2026: 127.90% and -2.00% -> 123.34%", () => {
    expect(pct2(totalReturn(1.2790303, -0.02002997))).toBeCloseTo(123.34, 2);
  });
  it("Shoshi 2026 -> 5.04%", () => {
    expect(pct2(totalReturn(0.2382993819731357, -0.151716958))).toBeCloseTo(5.04, 2);
  });
  it("null H2 means H1 only", () => {
    expect(totalReturn(0.1, null)).toBeCloseTo(0.1, 12);
  });
});

describe("halfReturn", () => {
  it("Shoshan H1 -> 6.91%", () => {
    const h1 = mk([
      [10, 21.23, 30.97], [10, 20.35, 37.05], [15, 16.39, 11.9], [15, 22150, 19720],
      [10, 71.18, 41.1], [15, 3669, 5221], [15, 62.97, 44.21], [10, 83.71, 102.32],
    ]);
    expect(pct2(halfReturn(h1))).toBeCloseTo(6.91, 2);
  });
  it("Shoshan H2 -> -15.17%", () => {
    const h2 = mk([
      [30, 247.5, 185.5], [10, 175, 269.2], [20, 1586, 1064],
      [10, 88.86, 30.13], [15, 48.64, 44.21], [15, 238.34, 262.47],
    ]);
    expect(pct2(halfReturn(h2))).toBeCloseTo(-15.17, 2);
  });
  it("empty is 0", () => {
    expect(halfReturn([])).toBe(0);
  });
});

describe("ilsAdjustedReturn", () => {
  it("USD compounds fx", () => {
    expect(ilsAdjustedReturn(0.1, "USD", -0.05)).toBeCloseTo(1.1 * 0.95 - 1, 12);
  });
  it("ILS unchanged", () => {
    expect(ilsAdjustedReturn(0.1, "ILS", -0.05)).toBe(0.1);
  });
});

describe("rankParticipants", () => {
  it("ranks highest first with ties sharing rank", () => {
    const r = rankParticipants([
      { id: "a", total: 0.1 }, { id: "b", total: 0.3 }, { id: "c", total: 0.1 }, { id: "d", total: -0.2 },
    ]);
    const m = Object.fromEntries(r.map((x) => [x.id, x.rank]));
    expect(m).toEqual({ b: 1, a: 2, c: 2, d: 4 });
    expect(r[0].id).toBe("b");
  });

  it("breaks 2-decimal ties by lower realized volatility (PRD §4.14)", () => {
    const r = rankParticipants([
      { id: "highVol", total: 0.12341, volatility: 0.35 },
      { id: "lowVol", total: 0.12344, volatility: 0.18 },
      { id: "other", total: 0.05, volatility: 0.1 },
    ]);
    expect(r.map((x) => [x.id, x.rank])).toEqual([
      ["lowVol", 1],
      ["highVol", 2],
      ["other", 3],
    ]);
  });
});

describe("holdingReturn (delisting freeze)", () => {
  it("uses frozenPrice instead of currentPrice when delisted (PRD §4.12)", () => {
    expect(
      holdingReturn({ entryPrice: 100, currentPrice: 0.01, frozenPrice: 125 }),
    ).toBeCloseTo(0.25, 10);
  });
});
