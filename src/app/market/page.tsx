import { Suspense } from "react";
import type { Metadata } from "next";
import { requireApprovedUser } from "@/lib/auth";
import { loadCompetitionData } from "@/lib/competition-data";
import { loadMarketOverview } from "@/lib/market";
import { AuthenticatedShell } from "@/components/authenticated-shell";
import { MarketView } from "@/components/market-view";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "מצב שוק · מסודרים 2027",
  description: "מדדים, ריבית, מטבע, מפת חום של 11 סקטורים וביצועי פאקטורים",
};

async function MarketLoader() {
  const { profile } = await requireApprovedUser();
  const [market, competition] = await Promise.all([
    loadMarketOverview(),
    loadCompetitionData(profile.id),
  ]);

  const showMovers = competition.h1Locked || profile.is_admin;
  const movers = showMovers
    ? [...competition.allStocks]
        .filter((s) => s.dailyChange !== null)
        .sort((a, b) => Math.abs(b.dailyChange ?? 0) - Math.abs(a.dailyChange ?? 0))
        .slice(0, 8)
    : [];

  return <MarketView market={market} movers={movers} showMovers={showMovers} />;
}

export default function MarketPage() {
  return (
    <AuthenticatedShell>
      <Suspense
        fallback={
          <Card className="border shadow-xs">
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              טוען את נתוני השוק…
            </CardContent>
          </Card>
        }
      >
        <MarketLoader />
      </Suspense>
    </AuthenticatedShell>
  );
}
