import { Suspense } from "react";
import type { Metadata } from "next";
import { getActiveSeason, requireApprovedUser } from "@/lib/auth";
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
  searchParams: Promise<{ participant?: string }>;
}) {
  const { configured, profile } = await requireApprovedUser();
  const season = await getActiveSeason();
  const params = await searchParams;
  const half: 1 | 2 = 1;
  const lockAt = new Date(season.h1_lock_at);
  const rules = {
    maxStocks: season.max_stocks,
    maxWeight: season.max_weight,
    totalWeight: season.total_weight,
  };

  if (!configured) {
    return (
      <PortfolioBuilder
        half={half}
        rules={rules}
        lockAtIso={season.h1_lock_at}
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

  let initialStatus: PortfolioStatus = "draft";
  let initialHoldings: EditableHolding[] = [];

  if (supabase && participantId) {
    const { data: portfolio } = await supabase
      .from("portfolios")
      .select("id, status")
      .eq("participant_id", participantId)
      .eq("half", half)
      .maybeSingle();

    if (portfolio) {
      initialStatus = portfolio.status as PortfolioStatus;

      const { data: rows } = await supabase
        .from("holdings")
        .select(
          "id, symbol, weight, instruments(symbol, name, exchange, currency, asset_type, sector, country)",
        )
        .eq("portfolio_id", portfolio.id)
        .order("weight", { ascending: false });

      if (rows) {
        initialHoldings = rows.map((r) => {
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
      }
    }
  }

  const locked =
    !profile.is_admin && (initialStatus === "locked" || isLocked(new Date(), lockAt));

  return (
    <PortfolioBuilder
      half={half}
      rules={rules}
      lockAtIso={season.h1_lock_at}
      initialStatus={initialStatus}
      initialHoldings={initialHoldings}
      locked={locked}
      configured={true}
      editingParticipant={editingParticipant}
    />
  );
}

export default function PortfolioPage({
  searchParams,
}: {
  searchParams: Promise<{ participant?: string }>;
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
