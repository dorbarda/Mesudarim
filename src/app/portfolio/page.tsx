import { Suspense } from "react";
import type { Metadata } from "next";
import { getActiveSeason, requireApprovedUser } from "@/lib/auth";
import { loadCompetitionData } from "@/lib/competition-data";
import { isLocked } from "@/lib/rules";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { AssetType, PortfolioStatus } from "@/lib/supabase/types";
import { AuthenticatedShell } from "@/components/authenticated-shell";
import {
  PortfolioBuilder,
  type EditableHolding,
} from "@/components/portfolio-builder";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "התיק שלי · מסודרים 2027",
  description: "בחירת מניות, משקלים וניתוח סיכון מהיר לתחרות ההשקעות",
};

const DEMO_INITIAL_HOLDINGS: EditableHolding[] = [
  {
    symbol: "NVDA",
    name: "NVIDIA Corporation",
    exchange: "NASDAQ",
    currency: "USD",
    assetType: "equity",
    sector: "Technology",
    country: "US",
    weight: 20,
  },
  {
    symbol: "TEVA.TA",
    name: "טבע תעשיות פרמצבטיות (Teva)",
    exchange: "TLV",
    currency: "ILA",
    assetType: "equity",
    sector: "Healthcare",
    country: "IL",
    weight: 15,
  },
  {
    symbol: "SOFI",
    name: "SoFi Technologies, Inc.",
    exchange: "NASDAQ",
    currency: "USD",
    assetType: "equity",
    sector: "Financial Services",
    country: "US",
    weight: 15,
  },
  {
    symbol: "NXSN.TA",
    name: "נקסט ויז'ן (Next Vision)",
    exchange: "TLV",
    currency: "ILA",
    assetType: "equity",
    sector: "Industrials",
    country: "IL",
    weight: 15,
  },
  {
    symbol: "OSCR",
    name: "Oscar Health, Inc.",
    exchange: "NYSE",
    currency: "USD",
    assetType: "equity",
    sector: "Healthcare",
    country: "US",
    weight: 20,
  },
];

async function PortfolioLoader({
  searchParams,
}: {
  searchParams: Promise<{ participant?: string; half?: string }>;
}) {
  const { configured, profile } = await requireApprovedUser();
  const season = await getActiveSeason();
  const params = await searchParams;
  const now = new Date();
  const h1LockAt = new Date(season.h1_lock_at);
  const h2OpenAt = new Date(season.h2_open_at);
  const h2LockAt = new Date(season.h2_lock_at);
  const h1Locked = isLocked(now, h1LockAt);
  const h2Open = now.getTime() >= h2OpenAt.getTime() && !isLocked(now, h2LockAt);

  // Default to H2 automatically once H2 rebalancing window opens
  const half: 1 | 2 =
    params.half === "2" ? 2 : params.half === "1" ? 1 : h2Open ? 2 : 1;

  const activeLockIso = half === 1 ? season.h1_lock_at : season.h2_lock_at;
  const activeLockAt = new Date(activeLockIso);

  const rules = {
    maxStocks: season.max_stocks,
    maxWeight: season.max_weight,
    totalWeight: season.total_weight,
  };

  if (!configured) {
    return (
      <PortfolioBuilder
        half={half}
        showHalfSwitcher={true}
        h2Open={h2Open}
        h1HoldingsForCopy={DEMO_INITIAL_HOLDINGS}
        rules={rules}
        lockAtIso={activeLockIso}
        initialStatus="draft"
        initialHoldings={DEMO_INITIAL_HOLDINGS}
        locked={false}
        configured={false}
      />
    );
  }

  const supabase = await createServerSupabaseClient();
  let participantId: string | null = null;
  let editingParticipant: { id: string; name: string } | null = null;

  if (supabase) {
    if (params.participant && profile.is_admin) {
      const { data: target } = await supabase
        .from("participants")
        .select("id, name")
        .eq("id", params.participant)
        .maybeSingle();
      if (target) {
        participantId = target.id;
        editingParticipant = target;
      }
    }

    if (!participantId) {
      const { data: own } = await supabase
        .from("participants")
        .select("id")
        .eq("season_id", season.id)
        .eq("user_id", profile.id)
        .maybeSingle();
      participantId = own?.id ?? null;
    }
  }

  async function loadHalfHoldings(targetHalf: 1 | 2): Promise<{
    status: PortfolioStatus;
    holdings: EditableHolding[];
  }> {
    if (!supabase || !participantId) {
      return { status: "draft", holdings: [] };
    }
    const { data: portfolio } = await supabase
      .from("portfolios")
      .select("id, status")
      .eq("participant_id", participantId)
      .eq("half", targetHalf)
      .maybeSingle();

    if (!portfolio) return { status: "draft", holdings: [] };

    const { data: rows } = await supabase
      .from("holdings")
      .select(
        "id, symbol, weight, instruments(symbol, name, exchange, currency, asset_type, sector, country)",
      )
      .eq("portfolio_id", portfolio.id)
      .order("weight", { ascending: false });

    const holdings: EditableHolding[] = (rows ?? []).map((r) => {
      const inst = Array.isArray(r.instruments) ? r.instruments[0] : r.instruments;
      return {
        id: r.id,
        symbol: r.symbol,
        weight: Number(r.weight),
        name: inst?.name ?? r.symbol,
        exchange: inst?.exchange ?? null,
        currency: inst?.currency ?? (r.symbol.endsWith(".TA") ? "ILA" : "USD"),
        assetType: (inst?.asset_type ?? "equity") as AssetType,
        sector: inst?.sector ?? null,
        country: inst?.country ?? null,
      };
    });

    return { status: portfolio.status as PortfolioStatus, holdings };
  }

  const activeData = await loadHalfHoldings(half);
  const h1ForCopy = half === 2 ? (await loadHalfHoldings(1)).holdings : [];

  const locked =
    !profile.is_admin &&
    (activeData.status === "locked" ||
      isLocked(now, activeLockAt) ||
      (half === 2 && now.getTime() < h2OpenAt.getTime()));

  // When locked, enrich holdings with live stock returns (DESIGN §5.2)
  let enrichedHoldings = activeData.holdings;
  if ((locked || h1Locked) && participantId && activeData.holdings.length > 0) {
    const comp = await loadCompetitionData(profile.id);
    const entry = comp.entries.find((e) => e.id === participantId);
    const evalList = entry ? (half === 2 ? entry.h2Holdings : entry.h1Holdings) : [];
    const retBySym = new Map(evalList.map((e) => [e.symbol, e.stockReturn]));
    enrichedHoldings = activeData.holdings.map((h) => ({
      ...h,
      stockReturn: retBySym.get(h.symbol) ?? null,
    }));
  }

  return (
    <PortfolioBuilder
      key={`${participantId ?? "self"}-h${half}`}
      half={half}
      showHalfSwitcher={h1Locked || h2Open || profile.is_admin}
      h2Open={h2Open}
      h1HoldingsForCopy={h1ForCopy}
      rules={rules}
      lockAtIso={activeLockIso}
      initialStatus={activeData.status}
      initialHoldings={enrichedHoldings}
      locked={locked}
      configured={true}
      editingParticipant={editingParticipant}
    />
  );
}

export default function PortfolioPage({
  searchParams,
}: {
  searchParams: Promise<{ participant?: string; half?: string }>;
}) {
  return (
    <AuthenticatedShell>
      <Suspense
        fallback={
          <Card className="border shadow-xs">
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              טוען את התיק שלך…
            </CardContent>
          </Card>
        }
      >
        <PortfolioLoader searchParams={searchParams} />
      </Suspense>
    </AuthenticatedShell>
  );
}
