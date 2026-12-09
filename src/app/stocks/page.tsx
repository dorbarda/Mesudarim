import { Suspense } from "react";
import type { Metadata } from "next";
import { EyeOff } from "lucide-react";
import { requireApprovedUser } from "@/lib/auth";
import { loadCompetitionData } from "@/lib/competition-data";
import { formatDateTimeIL } from "@/lib/format";
import { AuthenticatedShell } from "@/components/authenticated-shell";
import { AllStocksView } from "@/components/all-stocks-view";
import { Card, CardContent } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "כל המניות · מסודרים 2027",
  description: "דירוג כל המניות שנבחרו בתחרות ההשקעות של מסודרים 2027",
};

async function StocksLoader() {
  const { profile } = await requireApprovedUser();
  const data = await loadCompetitionData(profile.id);

  if (!data.h1Locked && !profile.is_admin) {
    return (
      <Card className="border shadow-xs">
        <CardContent className="flex flex-col items-center gap-3 px-6 py-12 text-center">
          <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <EyeOff className="size-5" />
          </div>
          <h1 className="text-xl font-semibold">כל המניות מוסתרות עד הנעילה</h1>
          <p className="max-w-sm text-sm text-muted-foreground">
            מיד אחרי שעת הנעילה ב-{formatDateTimeIL(data.season.h1_lock_at)} תוכלו לראות כאן את כל המניות שנבחרו בתחרות, מדורגות לפי תשואה ומי בחר כל אחת.
          </p>
        </CardContent>
      </Card>
    );
  }

  return <AllStocksView stocks={data.allStocks} />;
}

export default function StocksPage() {
  return (
    <AuthenticatedShell>
      <Suspense
        fallback={
          <Card className="border shadow-xs">
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              טוען את רשימת המניות…
            </CardContent>
          </Card>
        }
      >
        <StocksLoader />
      </Suspense>
    </AuthenticatedShell>
  );
}
