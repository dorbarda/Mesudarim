import { NextResponse, type NextRequest } from "next/server";
import { authenticateAgentRequest } from "@/lib/agent-auth";
import { resolveEffectiveDateIL } from "@/lib/active-trader";
import { createServiceRoleClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const agent = await authenticateAgentRequest(request);
  if (!agent) {
    return NextResponse.json(
      { error: "Unauthorized. Provide Authorization: Bearer msd_..." },
      { status: 401 },
    );
  }

  const supabase = createServiceRoleClient();
  if (!supabase) {
    return NextResponse.json({ error: "Database not configured" }, { status: 500 });
  }

  const [{ data: season }, { data: portfolios }, { data: rebalances }, { data: latestSnap }] =
    await Promise.all([
      supabase.from("seasons").select("*").eq("id", agent.seasonId).single(),
      supabase
        .from("portfolios")
        .select("id, half, status, updated_at")
        .eq("participant_id", agent.participantId)
        .order("half", { ascending: false }),
      supabase
        .from("daily_rebalances")
        .select("effective_date, holdings, trades_diff, turnover, note, updated_at")
        .eq("participant_id", agent.participantId)
        .order("effective_date", { ascending: false })
        .limit(10),
      supabase
        .from("daily_snapshots")
        .select("snapshot_date, total_return, h1_return, h2_return, daily_change, rank")
        .eq("participant_id", agent.participantId)
        .order("snapshot_date", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

  const activePortfolio = portfolios?.[0] ?? null;
  let currentHoldings: { symbol: string; weight: number }[] = [];
  if (activePortfolio) {
    const { data: hRows } = await supabase
      .from("holdings")
      .select("symbol, weight")
      .eq("portfolio_id", activePortfolio.id)
      .order("weight", { ascending: false });
    currentHoldings = (hRows ?? []).map((h) => ({
      symbol: h.symbol,
      weight: Number(h.weight),
    }));
  }

  return NextResponse.json({
    agent: {
      participantId: agent.participantId,
      name: agent.name,
      kind: agent.kind,
    },
    rules: {
      maxStocks: Number(season?.max_stocks ?? 10),
      minStocks: 5,
      maxWeightPercent: Number(season?.max_weight ?? 20),
      totalWeightPercent: Number(season?.total_weight ?? 100),
      commissionsPercent: 0,
      dailyCutoffIsraelTime: "22:00",
      nextEffectiveDate: resolveEffectiveDateIL(new Date()),
    },
    performance: latestSnap
      ? {
          asOfDate: latestSnap.snapshot_date,
          rank: latestSnap.rank,
          totalReturn: Number(latestSnap.total_return),
          h1Return: latestSnap.h1_return !== null ? Number(latestSnap.h1_return) : null,
          h2Return: latestSnap.h2_return !== null ? Number(latestSnap.h2_return) : null,
          dailyChange: latestSnap.daily_change !== null ? Number(latestSnap.daily_change) : null,
        }
      : null,
    currentHoldings,
    recentJournal: rebalances ?? [],
  });
}
