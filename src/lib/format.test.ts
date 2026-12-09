import { describe, expect, it } from "vitest";
import { formatCountdown, formatDateIL, formatPercent, formatPrice } from "./format";

describe("formatPercent", () => {
  it("formats positive and negative percentages with 2 decimals and minus U+2212", () => {
    expect(formatPercent(0.1234)).toBe("+12.34%");
    expect(formatPercent(-0.0504)).toBe("−5.04%");
    expect(formatPercent(0)).toBe("0.00%");
  });
});

describe("formatPrice", () => {
  it("formats USD with $ and TASE ILA in agorot", () => {
    expect(formatPrice(142.5, "USD")).toBe("$142.50");
    expect(formatPrice(4250, "ILA")).toBe("4,250 אג'");
  });
});

describe("formatDateIL", () => {
  it("formats DD.MM.YYYY", () => {
    expect(formatDateIL(new Date(2026, 11, 31))).toBe("31.12.2026");
  });
});

describe("formatCountdown", () => {
  it("formats days, hours, and locked state", () => {
    const lock = new Date("2026-12-31T20:00:00Z");
    expect(formatCountdown(new Date("2026-12-19T20:00:00Z"), lock)).toBe("ננעל בעוד 12 ימים");
    expect(formatCountdown(new Date("2027-01-01T00:00:00Z"), lock)).toBe("התיק נעול");
  });
});
