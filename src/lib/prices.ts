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
  price?: number | null;
  dailyChange?: number | null;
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

const YAHOO_HOSTS = [
  "https://query1.finance.yahoo.com",
  "https://query2.finance.yahoo.com",
];

interface YahooChartMeta {
  regularMarketPrice?: number;
  chartPreviousClose?: number;
  previousClose?: number;
  currency?: string;
  shortName?: string;
  longName?: string;
  fullExchangeName?: string;
  exchangeName?: string;
}

interface YahooChartResponse {
  chart?: {
    result?: {
      meta?: YahooChartMeta;
      timestamp?: number[];
      indicators?: {
        quote?: { close?: (number | null)[] }[];
        adjclose?: { adjclose?: (number | null)[] }[];
      };
    }[];
  };
}

async function fetchYahooChartRaw(
  symbol: string,
  queryString: string,
): Promise<{ result: NonNullable<NonNullable<YahooChartResponse["chart"]>["result"]>[number] | null; error?: string }> {
  let lastError = "unknown";
  for (const host of YAHOO_HOSTS) {
    try {
      const url = `${host}/v8/finance/chart/${encodeURIComponent(symbol)}?${queryString}`;
      const res = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
        cache: "no-store",
      });
      if (!res.ok) {
        lastError = `${host} HTTP ${res.status}`;
        continue;
      }
      const json = (await res.json()) as YahooChartResponse;
      const first = json?.chart?.result?.[0];
      if (first) return { result: first };
      lastError = `${host} empty result`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  return { result: null, error: lastError };
}

async function fetchDirectYahooQuote(symbol: string): Promise<{ quote: QuoteData | null; error?: string }> {
  const { result, error } = await fetchYahooChartRaw(symbol, "range=5d&interval=1d");
  const meta = result?.meta;
  if (!meta || typeof meta.regularMarketPrice !== "number" || !(meta.regularMarketPrice > 0)) {
    return { quote: null, error: error ?? "no regularMarketPrice" };
  }
  const prev = meta.previousClose ?? meta.chartPreviousClose;
  const dailyChange =
    typeof prev === "number" && prev > 0 ? meta.regularMarketPrice / prev - 1 : null;

  return {
    quote: {
      symbol,
      price: meta.regularMarketPrice,
      dailyChange,
      currency: meta.currency || inferCurrencyFromSymbol(symbol),
      name: meta.shortName || meta.longName || symbol,
      exchange: meta.fullExchangeName || meta.exchangeName || null,
      source: "yahoo",
      asOf: new Date().toISOString(),
    },
  };
}

/**
 * Fetches a single quote from Yahoo Finance (with crumb-free v8/chart fallback)
 * and falls back to Google Sheets CSV if configured.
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

  // If custom yahooQuote dependency is injected (unit tests), use it directly
  if (deps?.yahooQuote) {
    try {
      const q = await deps.yahooQuote(symbol);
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
      // Fall through to sheets
    }
  } else {
    // 1. Primary: crumb-free Yahoo v8 chart endpoint (reliable on serverless/Vercel)
    const direct = await fetchDirectYahooQuote(symbol);
    if (direct.quote) return direct.quote;

    // 2. Secondary: yahoo-finance2 quote
    try {
      const yf = getYahooClient();
      const q = await yf.quote(symbol);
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
      // Fall through to sheets
    }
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
 * Fetches multiple quotes efficiently (single batched yahoo-finance2 call first,
 * falling back to crumb-free v8/chart and then Google Sheets CSV for any missing symbols).
 */
export async function fetchQuotes(
  rawSymbols: string[],
): Promise<{ quotes: Map<string, QuoteData>; errors: Record<string, string> }> {
  const symbols = [...new Set(rawSymbols.map(normalizeSymbol).filter(Boolean))];
  const quotes = new Map<string, QuoteData>();
  const errors: Record<string, string> = {};
  if (symbols.length === 0) return { quotes, errors };

  // 1. Try single batched yahoo-finance2 quote call
  try {
    const yf = getYahooClient();
    const batch = await yf.quote(symbols);
    const list = Array.isArray(batch) ? batch : batch ? [batch] : [];
    for (const q of list) {
      if (q?.symbol && typeof q.regularMarketPrice === "number" && q.regularMarketPrice > 0) {
        const sym = normalizeSymbol(q.symbol);
        quotes.set(sym, {
          symbol: sym,
          price: q.regularMarketPrice,
          dailyChange:
            typeof q.regularMarketChangePercent === "number"
              ? q.regularMarketChangePercent / 100
              : null,
          currency: q.currency || inferCurrencyFromSymbol(sym),
          name: q.shortName || q.longName || sym,
          exchange: q.fullExchangeName || q.exchange || null,
          source: "yahoo",
          asOf: new Date().toISOString(),
        });
      }
    }
  } catch (err) {
    errors._batch = err instanceof Error ? err.message : String(err);
  }

  // 2. For any missing symbols, try crumb-free direct v8/chart sequentially to avoid 429 burst
  const missingAfterBatch = symbols.filter((s) => !quotes.has(s));
  for (const sym of missingAfterBatch) {
    const direct = await fetchDirectYahooQuote(sym);
    if (direct.quote) {
      quotes.set(sym, direct.quote);
    } else if (direct.error) {
      errors[sym] = direct.error;
    }
  }

  // 3. Google Sheets fallback for any still-missing symbols
  const missingAfterDirect = symbols.filter((s) => !quotes.has(s));
  if (missingAfterDirect.length > 0) {
    const sheets = await fetchSheetsFallbackMap();
    for (const sym of missingAfterDirect) {
      const fb = sheets.get(sym);
      if (fb) {
        quotes.set(sym, {
          symbol: sym,
          price: fb.price,
          dailyChange: null,
          currency: fb.currency,
          name: sym,
          exchange: null,
          source: "sheets",
          asOf: fb.updatedAt ?? new Date().toISOString(),
        });
      }
    }
  }

  return { quotes, errors };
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
  const p1 = Math.floor(new Date(fromDate).getTime() / 1000);
  const p2 = Math.floor(new Date(toDate).getTime() / 1000);

  // 1. Primary: crumb-free direct v8/chart endpoint
  const { result } = await fetchYahooChartRaw(
    symbol,
    `period1=${p1}&period2=${p2}&interval=1d&events=div,split`,
  );

  if (result?.timestamp?.length) {
    const closes = result.indicators?.quote?.[0]?.close ?? [];
    const adjCloses = result.indicators?.adjclose?.[0]?.adjclose ?? [];
    const points: HistoricalPricePoint[] = [];
    const seen = new Set<string>();

    for (let i = 0; i < result.timestamp.length; i++) {
      const ts = result.timestamp[i];
      const close = closes[i];
      if (!ts || typeof close !== "number" || !Number.isFinite(close) || close <= 0) {
        continue;
      }
      const isoDate = new Date(ts * 1000).toISOString().slice(0, 10);
      if (seen.has(isoDate)) continue;
      seen.add(isoDate);

      const rawAdj = adjCloses[i];
      const adjClose =
        typeof rawAdj === "number" && Number.isFinite(rawAdj) && rawAdj > 0
          ? rawAdj
          : close;

      points.push({ date: isoDate, close, adjClose });
    }

    if (points.length > 0) {
      return points.sort((a, b) => a.date.localeCompare(b.date));
    }
  }

  // 2. Fallback: yahoo-finance2 chart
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
