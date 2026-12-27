import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { requireApprovedUser } from "@/lib/auth";
import { loadCompetitionData } from "@/lib/competition-data";
import { AuthenticatedShell } from "@/components/authenticated-shell";
import { ParticipantDetail } from "@/components/participant-detail";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "דף משתתף · מסודרים 2027",
  description: "החזקות, תשואות וניתוח סיכון למשתתף בתחרות מסודרים 2027",
};

async function ParticipantLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { profile } = await requireApprovedUser();
  const { id } = await params;
  const data = await loadCompetitionData(profile.id);
  const entry = data.entries.find((e) => e.id === id);

  if (!entry) {
    notFound();
  }

  const canViewHoldings =
    data.h1Locked ||
    entry.isMe ||
    entry.kind === "benchmark" ||
    profile.is_admin;

  const allRebalances = data.rebalancesByParticipant[entry.id] ?? [];
  const visibleRebalances = data.h1Locked
    ? allRebalances.filter((r) => r.effective_date >= data.season.h1_entry_date)
    : allRebalances;

  return (
    <ParticipantDetail
      entry={entry}
      canViewHoldings={canViewHoldings}
      rebalances={visibleRebalances}
    />
  );
}

export default function ParticipantPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <AuthenticatedShell>
      <Suspense
        fallback={
          <Card className="border shadow-xs">
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              טוען את פרטי המשתתף…
            </CardContent>
          </Card>
        }
      >
        <ParticipantLoader params={params} />
      </Suspense>
    </AuthenticatedShell>
  );
}
