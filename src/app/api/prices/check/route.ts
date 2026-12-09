import { NextResponse, type NextRequest } from "next/server";
import { fetchQuotes, normalizeSymbol } from "@/lib/prices";

export async function GET(request: NextRequest) {
  const symbolParam = request.nextUrl.searchParams.get("symbol");
  const symbolsParam = request.nextUrl.searchParams.get("symbols");
  const debug = request.nextUrl.searchParams.get("debug") === "1";

  const list = symbolsParam
    ? symbolsParam
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 20)
    : symbolParam
      ? [symbolParam.trim()]
      : ["SPY", "NVDA", "TEVA.TA", "USDILS=X"];

  const { quotes: quoteMap, errors } = await fetchQuotes(list);

  const quotes = list.map((raw) => {
    const symbol = normalizeSymbol(raw);
    return { requested: raw, symbol, quote: quoteMap.get(symbol) ?? null };
  });

  return NextResponse.json({
    ok: quotes.some((q) => q.quote !== null),
    checkedAt: new Date().toISOString(),
    quotes,
    ...(debug ? { errors } : {}),
  });
}
