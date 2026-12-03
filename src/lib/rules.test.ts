import { describe, expect, it } from "vitest";
import { isLocked, validatePortfolio } from "./rules";

const h = (symbol: string, weight: number) => ({ symbol, weight });
const five = () => ["A", "B", "C", "D", "E"].map((s) => h(s, 20));
const codes = (r: ReturnType<typeof validatePortfolio>) => r.errors.map((e) => e.code);

describe("validatePortfolio", () => {
  it("accepts 5 x 20%", () => {
    const r = validatePortfolio(five());
    expect(r.ok).toBe(true);
    expect(r.errors).toEqual([]);
    expect(r.remaining).toBe(0);
  });
  it("rejects 11 stocks", () => {
    const hs = Array.from({ length: 11 }, (_, i) => h(`S${i}`, 100 / 11));
    expect(codes(validatePortfolio(hs))).toContain("too_many_stocks");
  });
  it("rejects a 21% weight", () => {
    const r = validatePortfolio([h("A", 21), h("B", 20), h("C", 20), h("D", 20), h("E", 19)]);
    expect(r.ok).toBe(false);
    expect(codes(r)).toContain("weight_too_high");
  });
  it("rejects sum 99% and reports remaining", () => {
    const r = validatePortfolio([h("A", 20), h("B", 20), h("C", 20), h("D", 20), h("E", 19)]);
    expect(r.ok).toBe(false);
    expect(codes(r)).toContain("sum_not_100");
    expect(r.remaining).toBe(1);
  });
  it("rejects duplicate symbols case-insensitively", () => {
    const r = validatePortfolio([h("zim", 20), h("ZIM", 20), h("C", 20), h("D", 20), h("E", 20)]);
    expect(codes(r)).toContain("duplicate_symbol");
  });
  it("rejects 0% weight", () => {
    const r = validatePortfolio([h("A", 0), h("B", 20), h("C", 20), h("D", 20), h("E", 20), h("F", 20)]);
    expect(codes(r)).toContain("weight_not_positive");
  });
  it("accepts a sum with float noise", () => {
    const hs = [h("A", 10.1), h("B", 20), h("C", 20), h("D", 20), h("E", 19.9), h("F", 10)];
    expect(validatePortfolio(hs).ok).toBe(true);
  });
  it("respects custom rules", () => {
    const r = validatePortfolio([h("A", 50), h("B", 50)], { maxStocks: 2, maxWeight: 50, totalWeight: 100 });
    expect(r.ok).toBe(true);
  });
});

describe("isLocked", () => {
  const lock = new Date("2027-01-01T00:00:00Z");
  it("is open before and locked at/after lock time", () => {
    expect(isLocked(new Date("2026-12-31T23:59:59Z"), lock)).toBe(false);
    expect(isLocked(lock, lock)).toBe(true);
    expect(isLocked(new Date("2027-01-02T00:00:00Z"), lock)).toBe(true);
  });
});
