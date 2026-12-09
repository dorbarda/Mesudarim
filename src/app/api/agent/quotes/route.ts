import { NextResponse, type NextRequest } from "next/server";
import { authenticateAgentRequest } from "@/lib/agent-auth";
import { fetchQuotes, normalizeSymbol } from "@/lib/prices";

export async function GET(request: NextRequest) {
  const agent = await authenticateAgentRequest(request);
  if (!agent) {
    return NextResponse.json(
      { error: "Unauthorized. Provide Authorization: Bearer msd_..." },
      { status: 401 },
    );
  }

  const symbolsParam = request.nextUrl.searchParams.get("symbols") ?? "";
  const list = symbolsParam
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 25);

  if (list.length === 0) {
    return NextResponse.json(
      { error: "Pass ?symbols=NVDA,AAPL,TEVA.TA" },
      { status: 400 },
    );
  }

  const { quotes } = await fetchQuotes(list);
  return NextResponse.json({
    asOf: new Date().toISOString(),
    quotes: list.map((raw) => {
      const symbol = normalizeSymbol(raw);
      return { symbol, quote: quotes.get(symbol) ?? null };
    }),
  });
}
