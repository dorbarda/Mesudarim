import { Suspense } from "react";
import type { Metadata } from "next";
import { getActiveSeason, requireAdmin } from "@/lib/auth";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { PortfolioStatus, ProfileRow } from "@/lib/supabase/types";
import { AuthenticatedShell } from "@/components/authenticated-shell";
import {
  AdminPanel,
  type AdminMarketUniverseItem,
  type AdminParticipantSummary,
} from "@/components/admin-panel";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "אדמין · מסודרים 2027",
  description: "ניהול משתתפים, תאריכים, מחירים ורשימת מצב השוק לתחרות מסודרים 2027",
};

const DEMO_PROFILES: ProfileRow[] = [
  {
    id: "demo-dor",
    email: "dor@mesudarim.local",
    display_name: "דור",
    avatar_url: null,
    is_admin: true,
    is_approved: true,
    created_at: "2026-12-01T10:00:00Z",
  },
  {
    id: "demo-pending-1",
    email: "shoshi@example.com",
    display_name: "שושי",
    avatar_url: null,
    is_admin: false,
    is_approved: false,
    created_at: "2026-12-09T09:00:00Z",
  },
];

const DEMO_PARTICIPANTS: AdminParticipantSummary[] = [
  { id: "p-dor", name: "דור", kind: "human", h1Status: "draft", holdingCount: 5 },
  { id: "p-shoshan", name: "שושן", kind: "human", h1Status: "submitted", holdingCount: 7 },
  { id: "p-claude", name: "Claude", kind: "bot", h1Status: "none", holdingCount: 0 },
  { id: "p-spy", name: "SPY", kind: "benchmark", h1Status: "submitted", holdingCount: 1 },
  { id: "p-qqq", name: "QQQ", kind: "benchmark", h1Status: "submitted", holdingCount: 1 },
  { id: "p-ta125", name: "TA-125", kind: "benchmark", h1Status: "submitted", holdingCount: 1 },
];

const DEMO_UNIVERSE: AdminMarketUniverseItem[] = [
  { symbol: "^GSPC", group_name: "indices", hebrew_name: "S&P 500", display_order: 1 },
  { symbol: "^TA125.TA", group_name: "indices", hebrew_name: 'ת"א 125', display_order: 5 },
  { symbol: "XLK", group_name: "sectors", hebrew_name: "טכנולוגיה", display_order: 1 },
  { symbol: "SPY", group_name: "factors", hebrew_name: "שוק (SPY)", display_order: 1 },
];

async function AdminLoader() {
  const { configured } = await requireAdmin();
  const season = await getActiveSeason();

  if (!configured) {
    return (
      <AdminPanel
        season={season}
        initialProfiles={DEMO_PROFILES}
        initialParticipants={DEMO_PARTICIPANTS}
        initialMarketUniverse={DEMO_UNIVERSE}
        configured={false}
      />
    );
  }

  const supabase = await createServerSupabaseClient();
  let profiles: ProfileRow[] = [];
  let participants: AdminParticipantSummary[] = [];
  let marketUniverse: AdminMarketUniverseItem[] = [];

  if (supabase) {
    const [
      { data: profileRows },
      { data: partRows },
      { data: portfolioRows },
      { data: universeRows },
    ] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, email, display_name, avatar_url, is_admin, is_approved, created_at")
        .order("created_at", { ascending: false }),
      supabase
        .from("participants")
        .select("id, name, kind")
        .eq("season_id", season.id)
        .order("kind", { ascending: true })
        .order("name", { ascending: true }),
      supabase.from("portfolios").select("id, participant_id, status").eq("half", 1),
      supabase
        .from("market_universe")
        .select("symbol, group_name, hebrew_name, display_order")
        .order("group_name", { ascending: true })
        .order("display_order", { ascending: true }),
    ]);

    profiles = (profileRows ?? []) as ProfileRow[];
    marketUniverse = (universeRows ?? []) as AdminMarketUniverseItem[];

    const poByParticipant = new Map<string, { id: string; status: PortfolioStatus }>();
    for (const po of portfolioRows ?? []) {
      poByParticipant.set(po.participant_id, {
        id: po.id,
        status: po.status as PortfolioStatus,
      });
    }

    participants = (partRows ?? []).map((p) => {
      const po = poByParticipant.get(p.id);
      return {
        id: p.id,
        name: p.name,
        kind: p.kind as "human" | "benchmark" | "bot",
        h1Status: po?.status ?? "none",
        holdingCount: 0,
      };
    });
  }

  return (
    <AdminPanel
      season={season}
      initialProfiles={profiles}
      initialParticipants={participants}
      initialMarketUniverse={marketUniverse}
      configured={true}
    />
  );
}

export default function AdminPage() {
  return (
    <AuthenticatedShell>
      <Suspense
        fallback={
          <Card className="border shadow-xs">
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              טוען את לוח הניהול…
            </CardContent>
          </Card>
        }
      >
        <AdminLoader />
      </Suspense>
    </AuthenticatedShell>
  );
}
