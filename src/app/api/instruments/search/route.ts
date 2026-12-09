import { NextResponse, type NextRequest } from "next/server";
import {
  fetchInstrumentMetadata,
  fetchQuotes,
  normalizeSymbol,
  searchInstruments,
  type InstrumentSearchResult,
} from "@/lib/prices";

const POPULAR_FALLBACK: InstrumentSearchResult[] = [
  { symbol: "NVDA", name: "NVIDIA Corporation", exchange: "NASDAQ", currency: "USD", assetType: "equity", sector: "Technology", country: "US" },
  { symbol: "AAPL", name: "Apple Inc.", exchange: "NASDAQ", currency: "USD", assetType: "equity", sector: "Technology", country: "US" },
  { symbol: "MSFT", name: "Microsoft Corporation", exchange: "NASDAQ", currency: "USD", assetType: "equity", sector: "Technology", country: "US" },
  { symbol: "GOOGL", name: "Alphabet Inc.", exchange: "NASDAQ", currency: "USD", assetType: "equity", sector: "Communication Services", country: "US" },
  { symbol: "AMZN", name: "Amazon.com, Inc.", exchange: "NASDAQ", currency: "USD", assetType: "equity", sector: "Consumer Cyclical", country: "US" },
  { symbol: "META", name: "Meta Platforms, Inc.", exchange: "NASDAQ", currency: "USD", assetType: "equity", sector: "Communication Services", country: "US" },
  { symbol: "SOFI", name: "SoFi Technologies, Inc.", exchange: "NASDAQ", currency: "USD", assetType: "equity", sector: "Financial Services", country: "US" },
  { symbol: "OSCR", name: "Oscar Health, Inc.", exchange: "NYSE", currency: "USD", assetType: "equity", sector: "Healthcare", country: "US" },
  { symbol: "DLO", name: "DLocal Limited", exchange: "NASDAQ", currency: "USD", assetType: "equity", sector: "Financial Services", country: "US" },
  { symbol: "SPY", name: "SPDR S&P 500 ETF Trust", exchange: "NYSEARCA", currency: "USD", assetType: "etf", sector: "ETF", country: "US" },
  { symbol: "QQQ", name: "Invesco QQQ Trust", exchange: "NASDAQ", currency: "USD", assetType: "etf", sector: "ETF", country: "US" },
  { symbol: "TEVA.TA", name: "טבע תעשיות פרמצבטיות (Teva)", exchange: "TLV", currency: "ILA", assetType: "equity", sector: "Healthcare", country: "IL" },
  { symbol: "NXSN.TA", name: "נקסט ויז'ן (Next Vision)", exchange: "TLV", currency: "ILA", assetType: "equity", sector: "Industrials", country: "IL" },
  { symbol: "LUMI.TA", name: "בנק לאומי (Bank Leumi)", exchange: "TLV", currency: "ILA", assetType: "equity", sector: "Financial Services", country: "IL" },
  { symbol: "POLI.TA", name: "בנק הפועלים (Bank Hapoalim)", exchange: "TLV", currency: "ILA", assetType: "equity", sector: "Financial Services", country: "IL" },
  { symbol: "ESLT.TA", name: "אלביט מערכות (Elbit Systems)", exchange: "TLV", currency: "ILA", assetType: "equity", sector: "Industrials", country: "IL" },
  { symbol: "NICE.TA", name: "נייס (NICE Ltd.)", exchange: "TLV", currency: "ILA", assetType: "equity", sector: "Technology", country: "IL" },
  { symbol: "BTC-USD", name: "Bitcoin USD", exchange: "CCC", currency: "USD", assetType: "crypto", sector: "Crypto", country: "Global" },
];

async function attachLivePrices(
  items: InstrumentSearchResult[],
): Promise<InstrumentSearchResult[]> {
  if (items.length === 0) return items;
  try {
    const { quotes } = await fetchQuotes(items.map((i) => i.symbol));
    return items.map((item) => {
      const q = quotes.get(normalizeSymbol(item.symbol));
      if (!q) return item;
      return {
        ...item,
        currency: q.currency || item.currency,
        price: q.price,
        dailyChange: q.dailyChange,
      };
    });
  } catch {
    return items;
  }
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  const enrichSymbol = request.nextUrl.searchParams.get("enrich")?.trim();

  if (enrichSymbol) {
    const meta = await fetchInstrumentMetadata(enrichSymbol);
    if (meta) {
      return NextResponse.json({ instrument: meta });
    }
    const norm = normalizeSymbol(enrichSymbol);
    const fallback = POPULAR_FALLBACK.find((i) => i.symbol === norm) ?? null;
    return NextResponse.json({ instrument: fallback });
  }

  if (!q) {
    const withPrices = await attachLivePrices(POPULAR_FALLBACK.slice(0, 8));
    return NextResponse.json({ results: withPrices });
  }

  try {
    const live = await searchInstruments(q);
    if (live.length > 0) {
      const withPrices = await attachLivePrices(live);
      return NextResponse.json({ results: withPrices });
    }
  } catch {
    // Fall through to local catalog
  }

  const lower = q.toLowerCase();
  const norm = normalizeSymbol(q).toLowerCase();
  const localMatches = POPULAR_FALLBACK.filter(
    (item) =>
      item.symbol.toLowerCase().includes(norm) ||
      item.symbol.toLowerCase().includes(lower) ||
      item.name.toLowerCase().includes(lower),
  );

  const withPrices = await attachLivePrices(localMatches);
  return NextResponse.json({ results: withPrices });
}
