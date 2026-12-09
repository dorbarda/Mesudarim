import { describe, expect, it } from "vitest";
import {
  fetchQuote,
  normalizeSymbol,
  parseGoogleSheetsCsv,
  resolveHebrewAlias,
} from "./prices";

describe("normalizeSymbol", () => {
  it("converts Google Finance TLV prefix to Yahoo .TA format", () => {
    expect(normalizeSymbol("TLV:NXSN")).toBe("NXSN.TA");
    expect(normalizeSymbol(" tlv:teva ")).toBe("TEVA.TA");
  });

  it("strips US exchange prefixes", () => {
    expect(normalizeSymbol("NASDAQ:NVDA")).toBe("NVDA");
    expect(normalizeSymbol("NYSE:OSCR")).toBe("OSCR");
  });

  it("preserves crypto and FX symbols", () => {
    expect(normalizeSymbol("btc-usd")).toBe("BTC-USD");
    expect(normalizeSymbol("USDILS=X")).toBe("USDILS=X");
  });
});

describe("resolveHebrewAlias", () => {
  it("maps Hebrew company names to Yahoo symbols", () => {
    expect(resolveHebrewAlias("טבע")).toContain("TEVA.TA");
    expect(resolveHebrewAlias("לאומי")).toContain("LUMI.TA");
    expect(resolveHebrewAlias("ביטקוין")).toContain("BTC-USD");
  });

  it("returns empty array for unknown text", () => {
    expect(resolveHebrewAlias("NVDA")).toEqual([]);
  });
});

describe("parseGoogleSheetsCsv", () => {
  it("parses CSV with header, TLV prefix, and ignores invalid rows", () => {
    const csv = [
      "symbol,price,currency,updated_at",
      "NVDA,142.5,USD,2026-12-31T21:00:00Z",
      "TLV:TEVA,6450,ILA,2026-12-31T15:00:00Z",
      "BROKEN,notanumber,USD",
      "ZERO,0,USD",
    ].join("\n");

    const map = parseGoogleSheetsCsv(csv);
    expect(map.size).toBe(2);
    expect(map.get("NVDA")?.price).toBe(142.5);
    expect(map.get("TEVA.TA")).toEqual({
      symbol: "TEVA.TA",
      price: 6450,
      currency: "ILA",
      updatedAt: "2026-12-31T15:00:00Z",
    });
  });
});

describe("fetchQuote", () => {
  it("uses Yahoo primary when available", async () => {
    const q = await fetchQuote("nvda", {
      yahooQuote: async () => ({
        regularMarketPrice: 138.25,
        regularMarketChangePercent: 2.5,
        currency: "USD",
        shortName: "NVIDIA Corp",
        exchange: "NMS",
      }),
      sheetsMap: async () => new Map(),
    });

    expect(q?.source).toBe("yahoo");
    expect(q?.symbol).toBe("NVDA");
    expect(q?.price).toBe(138.25);
    expect(q?.dailyChange).toBeCloseTo(0.025, 6);
  });

  it("falls back to Google Sheets when Yahoo throws", async () => {
    const fallbackMap = parseGoogleSheetsCsv("TLV:NXSN,5200,ILA,2026-12-31");
    const q = await fetchQuote("TLV:NXSN", {
      yahooQuote: async () => {
        throw new Error("Yahoo rate limited");
      },
      sheetsMap: async () => fallbackMap,
    });

    expect(q?.source).toBe("sheets");
    expect(q?.symbol).toBe("NXSN.TA");
    expect(q?.price).toBe(5200);
    expect(q?.currency).toBe("ILA");
  });

  it("returns null when both Yahoo and fallback miss", async () => {
    const q = await fetchQuote("UNKNOWN_XYZ", {
      yahooQuote: async () => null,
      sheetsMap: async () => new Map(),
    });
    expect(q).toBeNull();
  });
});
