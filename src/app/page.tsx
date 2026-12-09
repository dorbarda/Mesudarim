import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  EyeOff,
} from "lucide-react";
import { requireApprovedUser } from "@/lib/auth";
import { loadCompetitionData } from "@/lib/competition-data";
import { formatCountdown, formatDateTimeIL } from "@/lib/format";
import { AuthenticatedShell } from "@/components/authenticated-shell";
import { LeaderboardView } from "@/components/leaderboard-view";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

async function HomeContent() {
  const { profile } = await requireApprovedUser();
  const data = await loadCompetitionData(profile.id);
  const { season, h1Locked, entries, highlights, chartSeries, lastPriceUpdatedAt } = data;

  // After lock (31.12.2026 22:00 IL): show the full live Leaderboard & Chart (DESIGN §5.1)
  if (h1Locked) {
    return (
      <LeaderboardView
        year={season.year}
        entries={entries}
        highlights={highlights}
        chartSeries={chartSeries}
        lastUpdatedAt={lastPriceUpdatedAt}
      />
    );
  }

  // Before lock: show countdown, submission progress, and participant roster WITHOUT leaking picks (DESIGN §5.1)
  const lockAt = new Date(season.h1_lock_at);
  const countdown = formatCountdown(new Date(), lockAt);
  const competitors = entries.filter((e) => e.kind !== "benchmark");
  const benchmarks = entries.filter((e) => e.kind === "benchmark");
  const submittedCount = competitors.filter(
    (c) => c.h1Status === "submitted" || c.h1Status === "locked",
  ).length;
  const totalCompetitors = competitors.length;
  const pctSubmitted =
    totalCompetitors > 0 ? Math.round((submittedCount / totalCompetitors) * 100) : 0;

  return (
    <div className="space-y-5">
      <Card className="border shadow-xs">
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium text-primary">
                <Clock className="size-3.5" />
                <span>{countdown}</span>
              </div>
              <h1 className="text-2xl font-semibold tracking-tight">
                תחרות ההשקעות {season.year}
              </h1>
              <p className="text-sm text-muted-foreground">
                שלב בחירת התיקים ל-H1 פתוח עד {formatDateTimeIL(lockAt)}.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link
                href="/portfolio"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <span>ערוך את התיק שלי</span>
                <ArrowLeft className="size-4" />
              </Link>
              <Link
                href="/rules"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border bg-background px-3.5 text-sm font-medium transition-colors hover:bg-muted"
              >
                <BookOpen className="size-4" />
                <span>חוקים</span>
              </Link>
            </div>
          </div>

          <div className="space-y-2 border-t pt-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium">
                <span className="ltr-num font-semibold">{submittedCount}</span> מתוך{" "}
                <span className="ltr-num font-semibold">{totalCompetitors}</span> הגישו תיק
              </span>
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <EyeOff className="size-3.5" />
                <span>המניות מוסתרות עד הנעילה</span>
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${pctSubmitted}%` }}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="border shadow-xs">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">משתתפי העונה</CardTitle>
        </CardHeader>
        <CardContent className="divide-y p-0">
          {competitors.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">
              עדיין אין משתתפים רשומים לעונה זו.
            </div>
          ) : (
            competitors.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex items-center gap-2">
                  <Link
                    href={`/participants/${p.id}`}
                    className="text-sm font-medium hover:text-primary hover:underline"
                  >
                    {p.name}
                  </Link>
                  {p.isMe && (
                    <Badge
                      variant="outline"
                      className="border-primary/30 text-[10px] text-primary"
                    >
                      אני
                    </Badge>
                  )}
                  {p.kind === "bot" && (
                    <Badge variant="secondary" className="text-[10px]">
                      בוט
                    </Badge>
                  )}
                  {p.kind === "active_bot" && (
                    <Badge
                      variant="outline"
                      className="border-primary/40 bg-primary/10 text-[10px] text-primary"
                    >
                      סוחר יומי · AI
                    </Badge>
                  )}
                </div>

                {p.h1Status === "submitted" || p.h1Status === "locked" ? (
                  <Badge className="gap-1 bg-gain/15 text-gain hover:bg-gain/20">
                    <CheckCircle2 className="size-3" />
                    <span>הגיש</span>
                  </Badge>
                ) : p.h1Status === "draft" ? (
                  <Badge variant="outline" className="gap-1 text-muted-foreground">
                    <Clock className="size-3" />
                    <span>בטיוטה</span>
                  </Badge>
                ) : (
                  <span className="text-xs text-muted-foreground">טרם הגיש</span>
                )}
              </div>
            ))
          )}

          {benchmarks.map((b) => (
            <div
              key={b.id}
              className="flex items-center justify-between gap-3 bg-muted/40 px-4 py-2.5 text-muted-foreground"
            >
              <div className="flex items-center gap-2">
                <Badge variant="secondary" className="text-[10px]">
                  מדד
                </Badge>
                <span className="ltr-num text-sm font-medium">{b.name}</span>
              </div>
              <span className="text-xs">מדד ייחוס</span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

export default function HomePage() {
  return (
    <AuthenticatedShell>
      <Suspense
        fallback={
          <Card className="border shadow-xs">
            <CardContent className="p-8 text-center text-sm text-muted-foreground">
              טוען את התחרות…
            </CardContent>
          </Card>
        }
      >
        <HomeContent />
      </Suspense>
    </AuthenticatedShell>
  );
}
