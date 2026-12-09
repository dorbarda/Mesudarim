import { NextResponse, type NextRequest } from "next/server";
import { authenticateAgentRequest } from "@/lib/agent-auth";
import {
  computeTradeDiff,
  resolveEffectiveDateIL,
} from "@/lib/active-trader";
import { fetchQuotes, normalizeSymbol } from "@/lib/prices";
import { validatePortfolio } from "@/lib/rules";
import { createServiceRoleClient } from "@/lib/supabase/server";

interface RebalanceBody {
  holdings?: { symbol: string; weight: number }[];
  note?: string;
}

export async function POST(request: NextRequest) {
  const agent = await authenticateAgentRequest(request);
  if (!agent) {
    return NextResponse.json(
      { error: "Unauthorized. Provide Authorization: Bearer msd_..." },
      { status: 401 },
    );
  }

  let body: RebalanceBody;
  try {
    body = (await request.json()) as RebalanceBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const note = typeof body.note === "string" ? body.note.trim() : "";
  if (!note) {
    return NextResponse.json(
      { error: "Missing required field 'note' (short daily thought explaining today's decision)." },
      { status: 400 },
    );
  }
  if (note.length > 1000) {
    return NextResponse.json(
      { error: "Field 'note' must be 1000 characters or fewer." },
      { status: 400 },
    );
  }

  const supabase = createServiceRoleClient();
  if (!supabase) {
    return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  }

  const { data: season } = await supabase
    .from("seasons")
    .select("*")
    .eq("id", agent.seasonId)
    .single();

  if (!season) {
    return NextResponse.json({ error: "Active season not found" }, { status: 404 });
  }

  const rules = {
    maxStocks: Number(season.max_stocks),
    maxWeight: Number(season.max_weight),
    totalWeight: Number(season.total_weight),
  };

  const now = new Date();
  const effectiveDate = resolveEffectiveDateIL(now);
  const h2Started = now.getTime() >= new Date(season.h2_lock_at).getTime();
  const activeHalf: 1 | 2 = h2Started ? 2 : 1;

  // Load previous effective holdings (most recent rebalance strictly before effectiveDate, or current holdings)
  const { data: prevRebalance } = await supabase
    .from("daily_rebalances")
    .select("holdings")
    .eq("participant_id", agent.participantId)
    .lt("effective_date", effectiveDate)
    .order("effective_date", { ascending: false })
    .limit(1)
    .maybeSingle();

  let prevHoldings: { symbol: string; weight: number }[] = Array.isArray(prevRebalance?.holdings)
    ? (prevRebalance.holdings as { symbol: string; weight: number }[])
    : [];

  if (prevHoldings.length === 0) {
    const { data: existingPo } = await supabase
      .from("portfolios")
      .select("id")
      .eq("participant_id", agent.participantId)
      .eq("half", activeHalf)
      .maybeSingle();
    if (existingPo) {
      const { data: hRows } = await supabase
        .from("holdings")
        .select("symbol, weight")
        .eq("portfolio_id", existingPo.id);
      prevHoldings = (hRows ?? []).map((h) => ({
        symbol: h.symbol,
        weight: Number(h.weight),
      }));
    }
  }

  // If holdings omitted, keep previous holdings (journal-only "no changes today" entry)
  const hasNewHoldings = Array.isArray(body.holdings) && body.holdings.length > 0;
  const targetHoldings = hasNewHoldings
    ? body.holdings!.map((h) => ({
        symbol: normalizeSymbol(String(h.symbol ?? "")),
        weight: Math.round(Number(h.weight) * 100) / 100,
      }))
    : prevHoldings;

  if (targetHoldings.length === 0) {
    return NextResponse.json(
      { error: "Portfolio is currently empty — you must pass 'holdings' (5–10 stocks summing to 100%)." },
      { status: 400 },
    );
  }

  // Enforce identical competition rules (5–10 stocks, max 20%, sum 100%)
  const validation = validatePortfolio(targetHoldings, rules);
  if (!validation.ok) {
    return NextResponse.json(
      {
        error: "Portfolio violates competition rules",
        details: validation.errors,
        remaining: validation.remaining,
      },
      { status: 400 },
    );
  }

  // Verify every ticker is real and resolvable via Yahoo Finance when changing holdings
  if (hasNewHoldings) {
    const { quotes } = await fetchQuotes(targetHoldings.map((h) => h.symbol));
    const unknownSymbols = targetHoldings
      .map((h) => h.symbol)
      .filter((sym) => !quotes.has(sym));

    if (unknownSymbols.length > 0) {
      return NextResponse.json(
        {
          error: `Unknown or unpriced ticker symbols: ${unknownSymbols.join(", ")}. Use Yahoo format (e.g. NVDA, TEVA.TA, BTC-USD).`,
        },
        { status: 400 },
      );
    }

    // Upsert verified instruments into public.instruments
    const instrumentRows = targetHoldings.map((h) => {
      const q = quotes.get(h.symbol)!;
      return {
        symbol: h.symbol,
        name: q.name || h.symbol,
        exchange: q.exchange,
        currency: q.currency || (h.symbol.endsWith(".TA") ? "ILA" : "USD"),
        asset_type: h.symbol.endsWith("-USD")
          ? "crypto"
          : h.symbol.startsWith("^")
            ? "index"
            : "equity",
      };
    });

    await supabase
      .from("instruments")
      .upsert(instrumentRows, { onConflict: "symbol" });

    // Update Steph's current holdings row in portfolios/holdings so leaderboard chips & portfolio view stay live
    const { data: po, error: poErr } = await supabase
      .from("portfolios")
      .upsert(
        {
          participant_id: agent.participantId,
          half: activeHalf,
          status: "submitted",
          submitted_at: now.toISOString(),
          updated_at: now.toISOString(),
        },
        { onConflict: "participant_id,half" },
      )
      .select("id")
      .single();

    if (poErr || !po) {
      return NextResponse.json(
        { error: "Failed to update active portfolio" },
        { status: 500 },
      );
    }

    await supabase.from("holdings").delete().eq("portfolio_id", po.id);
    const { error: insErr } = await supabase.from("holdings").insert(
      targetHoldings.map((h) => ({
        portfolio_id: po.id,
        symbol: h.symbol,
        weight: h.weight,
      })),
    );
    if (insErr) {
      return NextResponse.json(
        { error: "Failed to save holdings" },
        { status: 500 },
      );
    }
  }

  const { diff, turnover } = computeTradeDiff(prevHoldings, targetHoldings);

  const { error: rebErr } = await supabase.from("daily_rebalances").upsert(
    {
      participant_id: agent.participantId,
      effective_date: effectiveDate,
      holdings: targetHoldings,
      trades_diff: diff,
      turnover,
      note,
      updated_at: now.toISOString(),
    },
    { onConflict: "participant_id,effective_date" },
  );

  if (rebErr) {
    return NextResponse.json(
      { error: "Failed to save daily rebalance journal entry" },
      { status: 500 },
    );
  }

  return NextResponse.json({
    ok: true,
    participant: agent.name,
    effectiveDate,
    turnoverPercent: turnover,
    tradesDiff: diff,
    holdings: targetHoldings,
    note,
  });
}
