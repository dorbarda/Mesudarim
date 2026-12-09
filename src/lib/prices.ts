import YahooFinance from "yahoo-finance2";
import type { AssetType } from "@/lib/supabase/types";

export interface QuoteData {
  symbol: string;
  price: number;
  dailyChange: number | null; // fraction, e.g. 0.015 = +1.5%
  currency: string;
  name: string;
  exchange: string | null;
  source: "yahoo" | "sheets";
  asOf: string;
}

export interface HistoricalPricePoint {
  date: string; // YYYY-MM-DD
  close: number;
  adjClose: number;
}

export interface InstrumentSearchResult {
  symbol: string;
  name: string;
  exchange: string;
  currency: string;
  assetType: AssetType;
  sector: string | null;
  country: string | null;
}

export interface SheetFallbackRow {
  symbol: string;
  price: number;
  currency: string;
  updatedAt: string | null;
}

const HEBREW_ALIASES: Record<string, string[]> = {
  טבע: ["TEVA.TA", "TEVA"],
  לאומי: ["LUMI.TA"],
  "בנק לאומי": ["LUMI.TA"],
  פועלים: ["POLI.TA"],
  "בנק הפועלים": ["POLI.TA"],
  דיסקונט: ["DSCT.TA"],
  מזרחי: ["MZTF.TA"],
  אלביט: ["ESLT.TA", "ESLT"],
  נייס: ["NICE.TA", "NICE"],
  "נקסט ויזן": ["NXSN.TA"],
  "נקסט ויז'ן": ["NXSN.TA"],
  עזריאלי: ["AZRG.TA"],
  מליסרון: ["MLSR.TA"],
  בזק: ["BEZQ.TA"],
  אורמת: ["ORA.TA", "ORA"],
  נובה: ["NVMI.TA", "NVMI"],
  קמטק: ["CAMT.TA", "CAMT"],
  טאואר: ["TSEM.TA", "TSEM"],
  אינבידיה: ["NVDA"],
  אנבידיה: ["NVDA"],
  אפל: ["AAPL"],
  מיקרוסופט: ["MSFT"],
  גוגל: ["GOOGL"],
  אמזון: ["AMZN"],
  מטא: ["META"],
  טסלה: ["TSLA"],
  ביטקוין: ["BTC-USD"],
  אתריום: ["ETH-USD"],
};

let yfInstance: InstanceType<typeof YahooFinance> | null = null;

function getYahooClient() {
  if (!yfInstance) {
    yfInstance = new YahooFinance({
      suppressNotices: ["yahooSurvey", "ripHistorical"],
    });
  }
  return yfInstance;
}

/**
 * Normalizes ticker symbols into Yahoo Finance format.
 * Converts Google Finance Tel Aviv prefix (TLV:NXSN -> NXSN.TA).
 */
export function normalizeSymbol(raw: string): string {
  const trimmed = raw.trim().toUpperCase();
  if (trimmed.startsWith("TLV:")) {
    return `${trimmed.slice(4)}.TA`;
  }
  if (trimmed.startsWith("NASDAQ:") || trimmed.startsWith("NYSE:") || trimmed.startsWith("NYSEARCA:")) {
    return trimmed.slice(trimmed.indexOf(":") + 1);
  }
  return trimmed;
}

/**
 * Resolves Hebrew stock nicknames to Yahoo symbols if matched.
 */
export function resolveHebrewAlias(query: string): string[] {
  const normalized = query.trim().replace(/[״"'׳]/g, "");
  if (!normalized) return [];
  const matches = new Set<string>();
  for (const [hebrew, symbols] of Object.entries(HEBREW_ALIASES)) {
    const cleanKey = hebrew.replace(/[״"'׳]/g, "");
    if (cleanKey.includes(normalized) || normalized.includes(cleanKey)) {
      symbols.forEach((s) => matches.add(s));
    }
  }
  return [...matches];
}

/**
 * Parses a published Google Sheets CSV fallback file.
 * Expected columns (header optional): symbol,price[,currency[,updated_at]]
 */
export function parseGoogleSheetsCsv(csvText: string): Map<string, SheetFallbackRow> {
  const map = new Map<string, SheetFallbackRow>();
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    const cols = line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    if (cols.length < 2) continue;

    const rawSymbol = cols[0];
    if (!rawSymbol || rawSymbol.toLowerCase() === "symbol" || rawSymbol.toLowerCase() === "ticker") {
      continue;
    }

    const price = Number(cols[1]);
    if (!Number.isFinite(price) || price <= 0) continue;

    const symbol = normalizeSymbol(rawSymbol);
    const currency = cols[2] || (symbol.endsWith(".TA") ? "ILA" : "USD");
    const updatedAt = cols[3] || null;

    map.set(symbol, { symbol, price, currency, updatedAt });
  }
  return map;
}

let sheetsCache: { fetchedAt: number; data: Map<string, SheetFallbackRow> } | null = null;
const SHEETS_TTL_MS = 5 * 60 * 1000;

export async function fetchSheetsFallbackMap(
  csvUrl: string | undefined = process.env.GOOGLE_SHEETS_FALLBACK_CSV_URL,
  fetchImpl: typeof fetch = fetch,
): Promise<Map<string, SheetFallbackRow>> {
  if (!csvUrl) return new Map();

  if (sheetsCache && Date.now() - sheetsCache.fetchedAt < SHEETS_TTL_MS) {
    return sheetsCache.data;
  }

  try {
    const res = await fetchImpl(csvUrl, { cache: "no-store" });
    if (!res.ok) return new Map();
    const text = await res.text();
    const parsed = parseGoogleSheetsCsv(text);
    sheetsCache = { fetchedAt: Date.now(), data: parsed };
    return parsed;
  } catch {
    return new Map();
  }
}

export function clearSheetsFallbackCache() {
  sheetsCache = null;
}

function mapQuoteType(quoteType?: string): AssetType {
  switch (quoteType?.toUpperCase()) {
    case "ETF":
      return "etf";
    case "CRYPTOCURRENCY":
      return "crypto";
    case "INDEX":
      return "index";
    case "CURRENCY":
      return "fx";
    default:
      return "equity";
  }
}

function inferCountryFromSymbol(symbol: string, exchange?: string): string {
  const upper = symbol.toUpperCase();
  if (upper.endsWith(".TA") || exchange?.toUpperCase().includes("TLV") || exchange?.toUpperCase().includes("TEL")) {
    return "IL";
  }
  if (upper.endsWith("-USD")) {
    return "Global";
  }
  return "US";
}

function inferCurrencyFromSymbol(symbol: string): string {
  if (symbol.toUpperCase().endsWith(".TA")) return "ILA";
  return "USD";
}

/**
 * Fetches a single quote from Yahoo Finance, falling back to Google Sheets CSV if configured.
 */
export async function fetchQuote(
  rawSymbol: string,
  deps?: {
    yahooQuote?: (symbol: string) => Promise<{
      regularMarketPrice?: number;
      regularMarketChangePercent?: number;
      currency?: string;
      shortName?: string;
      longName?: string;
      fullExchangeName?: string;
      exchange?: string;
    } | null>;
    sheetsMap?: () => Promise<Map<string, SheetFallbackRow>>;
  },
): Promise<QuoteData | null> {
  const symbol = normalizeSymbol(rawSymbol);

  try {
    const quoteFn =
      deps?.yahooQuote ??
      (async (sym: string) => {
        const yf = getYahooClient();
        const q = await yf.quote(sym);
        return q ?? null;
      });

    const q = await quoteFn(symbol);
    if (q && typeof q.regularMarketPrice === "number" && q.regularMarketPrice > 0) {
      return {
        symbol,
        price: q.regularMarketPrice,
        dailyChange:
          typeof q.regularMarketChangePercent === "number"
            ? q.regularMarketChangePercent / 100
            : null,
        currency: q.currency || inferCurrencyFromSymbol(symbol),
        name: q.shortName || q.longName || symbol,
        exchange: q.fullExchangeName || q.exchange || null,
        source: "yahoo",
        asOf: new Date().toISOString(),
      };
    }
  } catch {
    // Fall through to Google Sheets fallback
  }

  const sheets = deps?.sheetsMap ? await deps.sheetsMap() : await fetchSheetsFallbackMap();
  const fallback = sheets.get(symbol);
  if (fallback) {
    return {
      symbol,
      price: fallback.price,
      dailyChange: null,
      currency: fallback.currency,
      name: symbol,
      exchange: null,
      source: "sheets",
      asOf: fallback.updatedAt ?? new Date().toISOString(),
    };
  }

  return null;
}

/**
 * Fetches daily historical closes + adjClose from Yahoo Finance chart API.
 * Always returns both close and adjClose from the same pull (PRD §5).
 */
export async function fetchHistoricalPrices(
  rawSymbol: string,
  fromDate: Date | string,
  toDate: Date | string = new Date(),
): Promise<HistoricalPricePoint[]> {
  const symbol = normalizeSymbol(rawSymbol);
  const yf = getYahooClient();

  const chart = await yf.chart(symbol, {
    period1: fromDate,
    period2: toDate,
    interval: "1d",
  });

  const points: HistoricalPricePoint[] = [];
  const seen = new Set<string>();

  for (const row of chart.quotes ?? []) {
    if (!row.date || typeof row.close !== "number" || !Number.isFinite(row.close) || row.close <= 0) {
      continue;
    }
    const isoDate = new Date(row.date).toISOString().slice(0, 10);
    if (seen.has(isoDate)) continue;
    seen.add(isoDate);

    const adjClose =
      typeof row.adjclose === "number" && Number.isFinite(row.adjclose) && row.adjclose > 0
        ? row.adjclose
        : row.close;

    points.push({
      date: isoDate,
      close: row.close,
      adjClose,
    });
  }

  return points.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Searches instruments via Yahoo Finance (supporting US, Tel Aviv .TA, ETFs, Crypto, and Hebrew aliases).
 */
export async function searchInstruments(query: string): Promise<InstrumentSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const yf = getYahooClient();
  const hebrewTargets = resolveHebrewAlias(trimmed);
  const queriesToRun = hebrewTargets.length > 0 ? hebrewTargets : [normalizeSymbol(trimmed)];

  const allowedTypes = new Set(["EQUITY", "ETF", "CRYPTOCURRENCY", "INDEX"]);
  const results = new Map<string, InstrumentSearchResult>();

  for (const q of queriesToRun) {
    try {
      const res = await yf.search(q, { quotesCount: 10, newsCount: 0 });
      for (const item of res.quotes ?? []) {
        if (!item || !("isYahooFinance" in item) || !item.isYahooFinance) continue;
        const symbol = typeof item.symbol === "string" ? item.symbol : "";
        const quoteType = typeof item.quoteType === "string" ? item.quoteType : "";
        if (!symbol || !allowedTypes.has(quoteType)) continue;
        if (results.has(symbol)) continue;

        const exchange =
          (typeof item.exchDisp === "string" && item.exchDisp) ||
          (typeof item.exchange === "string" && item.exchange) ||
          "";

        const name =
          (typeof item.shortname === "string" && item.shortname) ||
          (typeof item.longname === "string" && item.longname) ||
          symbol;

        const sector =
          typeof item.sectorDisp === "string"
            ? item.sectorDisp
            : typeof item.sector === "string"
              ? item.sector
              : null;

        results.set(symbol, {
          symbol,
          name,
          exchange,
          currency: inferCurrencyFromSymbol(symbol),
          assetType: mapQuoteType(quoteType),
          sector,
          country: inferCountryFromSymbol(symbol, exchange),
        });
      }
    } catch {
      // Ignore individual query failure
    }
  }

  return [...results.values()].slice(0, 10);
}

/**
 * Enriches an instrument with sector, industry, country, currency and market cap via Yahoo quoteSummary.
 */
export async function fetchInstrumentMetadata(rawSymbol: string): Promise<{
  symbol: string;
  name: string;
  exchange: string | null;
  currency: string;
  assetType: AssetType;
  sector: string | null;
  industry: string | null;
  country: string | null;
  marketCap: number | null;
} | null> {
  const symbol = normalizeSymbol(rawSymbol);
  const yf = getYahooClient();

  try {
    const [quote, summary] = await Promise.all([
      yf.quote(symbol).catch(() => null),
      yf
        .quoteSummary(symbol, { modules: ["assetProfile", "price"] })
        .catch(() => null),
    ]);

    if (!quote && !summary) return null;

    const profile = summary?.assetProfile;
    const priceMod = summary?.price;
    const exchange =
      quote?.fullExchangeName || quote?.exchange || priceMod?.exchangeName || null;
    const currency = quote?.currency || priceMod?.currency || inferCurrencyFromSymbol(symbol);
    const quoteType = quote?.quoteType || priceMod?.quoteType;

    let country = profile?.country || inferCountryFromSymbol(symbol, exchange ?? undefined);
    if (country === "United States") country = "US";
    if (country === "Israel") country = "IL";

    return {
      symbol,
      name: quote?.shortName || quote?.longName || priceMod?.shortName || symbol,
      exchange,
      currency,
      assetType: mapQuoteType(quoteType),
      sector: profile?.sector || (quoteType === "ETF" ? "ETF" : quoteType === "CRYPTOCURRENCY" ? "Crypto" : null),
      industry: profile?.industry || null,
      country,
      marketCap: typeof quote?.marketCap === "number" ? quote.marketCap : null,
    };
  } catch {
    return null;
  }
}
