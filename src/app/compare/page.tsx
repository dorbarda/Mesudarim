import { Suspense } from "react";
import type { Metadata } from "next";
import { EyeOff } from "lucide-react";
import { requireApprovedUser } from "@/lib/auth";
import { loadCompetitionData } from "@/lib/competition-data";
import { computeCompareData } from "@/lib/compare";
import { formatDateTimeIL } from "@/lib/format";
import { AuthenticatedShell } from "@/components/authenticated-shell";
import { CompareView } from "@/components/compare-view";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "השוואת מתמודדים · מסודרים 2027",
  description: "השוואת סיכון מול תשואה, מדדי ביצוע וקורלציות בין המשתתפים",
};

async function CompareLoader() {
  const { profile } = await requireApprovedUser();
  const competition = await loadCompetitionData(profile.id);

  if (!competition.h1Locked && !profile.is_admin) {
    return (
      <Card className="border shadow-xs">
        <CardContent className="flex flex-col items-center gap-3 px-6 py-12 text-center">
          <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <EyeOff className="size-5" />
          </div>
          <h1 className="text-xl font-semibold">השוואת המתמודדים תיפתח אחרי הנעילה</h1>
          <p className="max-w-sm text-sm text-muted-foreground">
            מיד אחרי הנעילה ב-{formatDateTimeIL(competition.season.h1_lock_at)} תוכלו להשוות כאן סיכון מול תשואה, בטא, שארפ וקורלציות בין כל התיקים.
          </p>
        </CardContent>
      </Card>
    );
  }

  const compareData = await computeCompareData(competition.entries);
  return <CompareView data={compareData} />;
}

export default function ComparePage() {
  return (
    <AuthenticatedShell>
      <Suspense
        fallback={
          <Card className="border shadow-xs">
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              מחשב השוואת מתמודדים וקורלציות…
            </CardContent>
          </Card>
        }
      >
        <CompareLoader />
      </Suspense>
    </AuthenticatedShell>
  );
}
