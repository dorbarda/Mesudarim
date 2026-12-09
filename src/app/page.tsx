import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock,
  EyeOff,
  Lock,
} from "lucide-react";
import { getActiveSeason, requireApprovedUser } from "@/lib/auth";
import { isLocked } from "@/lib/rules";
import { formatCountdown, formatDateTimeIL } from "@/lib/format";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ParticipantKind, PortfolioStatus } from "@/lib/supabase/types";
import { AuthenticatedShell } from "@/components/authenticated-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface HomeParticipantRow {
  id: string;
  name: string;
  kind: ParticipantKind;
  status: PortfolioStatus | "none";
  isMe: boolean;
}

const DEMO_HOME_PARTICIPANTS: HomeParticipantRow[] = [
  { id: "p-dor", name: "דור", kind: "human", status: "draft", isMe: true },
  { id: "p-shoshan", name: "שושן", kind: "human", status: "submitted", isMe: false },
  { id: "p-shoshi", name: "שושי", kind: "human", status: "submitted", isMe: false },
  { id: "p-claude", name: "Claude", kind: "bot", status: "none", isMe: false },
  { id: "p-spy", name: "SPY", kind: "benchmark", status: "submitted", isMe: false },
  { id: "p-qqq", name: "QQQ", kind: "benchmark", status: "submitted", isMe: false },
  { id: "p-ta125", name: "TA-125", kind: "benchmark", status: "submitted", isMe: false },
];

async function HomeContent() {
  const { configured, profile } = await requireApprovedUser();
  const season = await getActiveSeason();
  const lockAt = new Date(season.h1_lock_at);
  const locked = isLocked(new Date(), lockAt);
  const countdown = formatCountdown(new Date(), lockAt);

  let rows: HomeParticipantRow[] = DEMO_HOME_PARTICIPANTS;

  if (configured) {
    const supabase = await createServerSupabaseClient();
    if (supabase) {
      const [{ data: partRows }, { data: portfolioRows }] = await Promise.all([
        supabase
          .from("participants")
          .select("id, name, kind, user_id")
          .eq("season_id", season.id)
          .order("name", { ascending: true }),
        supabase
          .from("portfolios")
          .select("participant_id, status")
          .eq("half", 1),
      ]);

      const statusByParticipant = new Map<string, PortfolioStatus>();
      for (const po of portfolioRows ?? []) {
        statusByParticipant.set(po.participant_id, po.status as PortfolioStatus);
      }

      rows = (partRows ?? []).map((p) => ({
        id: p.id,
        name: p.name,
        kind: p.kind as ParticipantKind,
        status: statusByParticipant.get(p.id) ?? "none",
        isMe: p.user_id === profile.id,
      }));
    }
  }

  const competitors = rows.filter((r) => r.kind !== "benchmark");
  const benchmarks = rows.filter((r) => r.kind === "benchmark");
  const submittedCount = competitors.filter(
    (c) => c.status === "submitted" || c.status === "locked",
  ).length;
  const totalCompetitors = competitors.length;
  const pctSubmitted =
    totalCompetitors > 0 ? Math.round((submittedCount / totalCompetitors) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* Pre-lock Countdown & CTA banner (docs/DESIGN.md §5.1 before 1.1) */}
      <Card className="border shadow-xs">
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-medium text-primary">
                {locked ? <Lock className="size-3.5" /> : <Clock className="size-3.5" />}
                <span>{locked ? "החצי הראשון נעול" : countdown}</span>
              </div>
              <h1 className="text-2xl font-semibold tracking-tight">
                תחרות ההשקעות {season.year}
              </h1>
              <p className="text-sm text-muted-foreground">
                {locked
                  ? "הבחירות ננעלו. טבלת הדירוג והתשואות יתעדכנו עם סגירת יום המסחר."
                  : `שלב בחירת התיקים ל-H1 פתוח עד ${formatDateTimeIL(lockAt)}.`}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link
                href="/portfolio"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <span>{locked ? "צפה בתיק שלי" : "ערוך את התיק שלי"}</span>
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

          {!locked && (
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
          )}
        </CardContent>
      </Card>

      {/* Participant submission roster */}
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
                  <span className="text-sm font-medium">{p.name}</span>
                  {p.isMe && (
                    <Badge variant="outline" className="text-[10px] text-primary border-primary/30">
                      אני
                    </Badge>
                  )}
                  {p.kind === "bot" && (
                    <Badge variant="secondary" className="text-[10px]">
                      בוט
                    </Badge>
                  )}
                </div>

                {p.status === "submitted" || p.status === "locked" ? (
                  <Badge className="gap-1 bg-gain/15 text-gain hover:bg-gain/20">
                    <CheckCircle2 className="size-3" />
                    <span>הגיש</span>
                  </Badge>
                ) : p.status === "draft" ? (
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

          {/* Benchmarks in gray rows (docs/DESIGN.md §5.1) */}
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
