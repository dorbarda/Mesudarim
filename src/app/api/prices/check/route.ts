import { NextResponse, type NextRequest } from "next/server";
import { fetchQuote, normalizeSymbol } from "@/lib/prices";

export async function GET(request: NextRequest) {
  const symbolParam = request.nextUrl.searchParams.get("symbol");
  const symbolsParam = request.nextUrl.searchParams.get("symbols");

  const list = symbolsParam
    ? symbolsParam
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 20)
    : symbolParam
      ? [symbolParam.trim()]
      : ["SPY", "NVDA", "TEVA.TA", "USDILS=X"];

  const quotes = await Promise.all(
    list.map(async (raw) => {
      const symbol = normalizeSymbol(raw);
      const quote = await fetchQuote(symbol);
      return { requested: raw, symbol, quote };
    }),
  );

  return NextResponse.json({
    ok: quotes.some((q) => q.quote !== null),
    checkedAt: new Date().toISOString(),
    quotes,
  });
}
