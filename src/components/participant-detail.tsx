"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Briefcase,
  EyeOff,
  Loader2,
  ScrollText,
  ShieldAlert,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ReturnBadge } from "@/components/return-badge";
import { MetricInfoDialog } from "@/components/metric-info-dialog";
import { formatDateIL, formatPercent, formatPrice } from "@/lib/format";
import type { EvaluatedHolding, LeaderboardEntry } from "@/lib/competition";
import type { FullPortfolioAnalytics } from "@/lib/analytics";
import type { DailyRebalanceRow } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

interface ParticipantDetailProps {
  entry: LeaderboardEntry;
  canViewHoldings: boolean;
  rebalances?: DailyRebalanceRow[];
}

export function ParticipantDetail({
  entry,
  canViewHoldings,
  rebalances = [],
}: ParticipantDetailProps) {
  const [half, setHalf] = useState<1 | 2>(entry.h2Holdings.length > 0 ? 2 : 1);
  const [analyticsMode, setAnalyticsMode] = useState<"expected" | "realized">("expected");
  const [analytics, setAnalytics] = useState<FullPortfolioAnalytics | null>(null);
  const [realizedDays, setRealizedDays] = useState(0);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);

  const isActiveBot = entry.kind === "active_bot";
  const sortedRebalances = [...rebalances].sort((a, b) =>
    b.effective_date.localeCompare(a.effective_date),
  );
  const daysWithTrades = sortedRebalances.filter(
    (r) => Array.isArray(r.trades_diff) && r.trades_diff.length > 0,
  ).length;
  const totalTurnover = sortedRebalances.reduce(
    (sum, r) => sum + Number(r.turnover ?? 0),
    0,
  );

  const holdings: EvaluatedHolding[] = half === 2 ? entry.h2Holdings : entry.h1Holdings;

  useEffect(() => {
    if (!canViewHoldings || holdings.length === 0) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoadingAnalytics(true);
      try {
        const res = await fetch("/api/portfolio/full-analytics", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: analyticsMode,
            participantId: entry.id,
            holdings: holdings.map((h) => ({
              symbol: h.symbol,
              weight: h.weight,
              currency: h.currency,
            })),
          }),
          signal: controller.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as {
            analytics: FullPortfolioAnalytics | null;
            realizedDaysAvailable?: number;
          };
          setAnalytics(data.analytics);
          setRealizedDays(data.realizedDaysAvailable ?? 0);
        }
      } catch {
        // Ignore aborted
      } finally {
        setLoadingAnalytics(false);
      }
    }, 50);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [canViewHoldings, holdings, analyticsMode, entry.id]);

  const maxFactorAbs = Math.max(
    1,
    ...(analytics?.factors?.loadings.map((l) => Math.abs(l.beta)) ?? [1]),
  );

  return (
    <div className="space-y-5">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowRight className="size-3.5" />
        <span>חזרה לטבלת הדירוג</span>
      </Link>

      {/* Participant Header Card (DESIGN §5.3) */}
      <Card className="border shadow-xs">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-center gap-3.5">
            {entry.kind === "benchmark" ? (
              <Badge variant="secondary" className="h-10 px-3 text-xs">
                מדד
              </Badge>
            ) : (
              <div
                className={cn(
                  "ltr-num flex size-11 items-center justify-center rounded-xl text-lg font-semibold",
                  entry.rank === 1
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-foreground",
                )}
              >
                {entry.rank ?? "—"}
              </div>
            )}

            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-semibold">{entry.name}</h1>
                {entry.isMe && (
                  <Badge variant="outline" className="border-primary/40 text-[10px] text-primary">
                    אני
                  </Badge>
                )}
                {isActiveBot && (
                  <Badge
                    variant="outline"
                    className="border-primary/40 bg-primary/10 text-[10px] text-primary"
                  >
                    סוחר יומי · AI
                  </Badge>
                )}
              </div>
              <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                <span>
                  H1: <ReturnBadge value={entry.h1Return} size="sm" showArrow={false} />
                </span>
                {entry.h2Return !== null && (
                  <span>
                    H2: <ReturnBadge value={entry.h2Return} size="sm" showArrow={false} />
                  </span>
                )}
                <span>
                  בשקלים: <ReturnBadge value={entry.ilsReturn} size="sm" showArrow={false} />
                </span>
              </div>
            </div>
          </div>

          <div className="text-end">
            <ReturnBadge value={entry.totalReturn} size="lg" />
            <div className="mt-0.5 text-xs text-muted-foreground">
              יומי: <ReturnBadge value={entry.dailyChange} size="sm" showArrow={true} />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Tabs: תיק / ניתוח / יומן מסחר (DESIGN §5.3) */}
      <Tabs defaultValue="portfolio" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="portfolio" className="gap-1.5">
              <Briefcase className="size-3.5" />
              <span>תיק</span>
            </TabsTrigger>
            <TabsTrigger value="analytics" className="gap-1.5">
              <BarChart3 className="size-3.5" />
              <span>ניתוח</span>
            </TabsTrigger>
            {isActiveBot && (
              <TabsTrigger value="journal" className="gap-1.5">
                <ScrollText className="size-3.5" />
                <span>יומן מסחר</span>
                {sortedRebalances.length > 0 && (
                  <span className="ltr-num rounded bg-muted px-1 text-[10px]">
                    {sortedRebalances.length}
                  </span>
                )}
              </TabsTrigger>
            )}
          </TabsList>

          {entry.h2Holdings.length > 0 && (
            <div className="inline-flex rounded-lg border bg-muted/60 p-0.5 text-xs">
              {([1, 2] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setHalf(h)}
                  className={cn(
                    "rounded-md px-2.5 py-1 font-medium transition-colors",
                    half === h ? "bg-card text-primary shadow-2xs" : "text-muted-foreground",
                  )}
                >
                  H{h}
                </button>
              ))}
            </div>
          )}
        </div>

        <TabsContent value="portfolio">
          <Card className="border shadow-xs">
            <CardContent className="p-0">
              {!canViewHoldings ? (
                <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-muted-foreground">
                  <EyeOff className="size-5" />
                  <p>המניות בתיק זה מוסתרות עד שעת הנעילה.</p>
                </div>
              ) : holdings.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  טרם נבחרו מניות לתיק זה.
                </div>
              ) : (
                <>
                  {isActiveBot && (
                    <div className="border-b bg-primary/[0.04] px-4 py-2 text-xs text-muted-foreground">
                      מציג את ההחזקות העדכניות להיום. התשואה הכוללת מחושבת לפי שווי תיק יומי מצטבר (NAV) מכל העסקאות בלשונית &quot;יומן מסחר&quot;.
                    </div>
                  )}
                  <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="border-b bg-muted/35 text-xs text-muted-foreground">
                      <tr>
                        <th className="px-4 py-2.5 text-start font-medium">מניה</th>
                        <th className="px-3 py-2.5 text-end font-medium">משקל</th>
                        <th className="hidden px-3 py-2.5 text-end font-medium sm:table-cell">
                          מחיר כניסה
                        </th>
                        <th className="hidden px-3 py-2.5 text-end font-medium sm:table-cell">
                          מחיר נוכחי
                        </th>
                        <th className="px-3 py-2.5 text-end font-medium">תשואה</th>
                        <th className="px-4 py-2.5 text-end font-medium">תרומה</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {holdings.map((h) => (
                        <tr key={h.symbol}>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              <span className="ltr-num font-semibold">{h.symbol}</span>
                              {h.delisted && (
                                <Badge variant="outline" className="h-4 px-1 text-[10px]">
                                  מוקפא
                                </Badge>
                              )}
                            </div>
                            <div className="max-w-[180px] truncate text-xs text-muted-foreground">
                              {h.name}
                            </div>
                          </td>
                          <td className="ltr-num px-3 py-3 text-end text-muted-foreground">
                            {h.weight}%
                          </td>
                          <td className="ltr-num hidden px-3 py-3 text-end text-xs text-muted-foreground sm:table-cell">
                            {h.entryDisplayPrice !== null
                              ? formatPrice(h.entryDisplayPrice, h.currency)
                              : "—"}
                          </td>
                          <td className="ltr-num hidden px-3 py-3 text-end text-xs sm:table-cell">
                            {h.currentPrice !== null
                              ? formatPrice(h.currentPrice, h.currency)
                              : "—"}
                          </td>
                          <td className="px-3 py-3 text-end">
                            <ReturnBadge value={h.stockReturn} size="sm" showArrow={false} />
                          </td>
                          <td className="px-4 py-3 text-end">
                            <ReturnBadge value={h.contribution} size="sm" showArrow={false} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t bg-muted/30 font-semibold">
                      <tr>
                        <td className="px-4 py-3" colSpan={5}>
                          סה&quot;כ תשואת H{half}
                        </td>
                        <td className="px-4 py-3 text-end">
                          <ReturnBadge
                            value={half === 2 ? entry.h2Return : entry.h1Return}
                            size="sm"
                            showArrow={false}
                          />
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Full Stage 3 Analysis Tab (DESIGN §5.3 & PRD §7) */}
        <TabsContent value="analytics" className="space-y-4">
          {!canViewHoldings ? (
            <Card className="border shadow-xs">
              <CardContent className="p-8 text-center text-sm text-muted-foreground">
                הניתוח יהיה זמין לאחר הנעילה, כשהמניות ייחשפו.
              </CardContent>
            </Card>
          ) : (
            <>
              {/* Expected / Realized mode toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg border bg-muted/60 p-0.5 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => setAnalyticsMode("expected")}
                    className={cn(
                      "rounded-md px-3 py-1.5 transition-colors",
                      analyticsMode === "expected"
                        ? "bg-card text-primary shadow-2xs"
                        : "text-muted-foreground",
                    )}
                  >
                    צפוי (שנה אחורה)
                  </button>
                  <button
                    type="button"
                    disabled={realizedDays < 30}
                    onClick={() => setAnalyticsMode("realized")}
                    className={cn(
                      "rounded-md px-3 py-1.5 transition-colors disabled:opacity-45",
                      analyticsMode === "realized"
                        ? "bg-card text-primary shadow-2xs"
                        : "text-muted-foreground",
                    )}
                  >
                    בפועל ({realizedDays}/30 ימים)
                  </button>
                </div>

                {loadingAnalytics && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Loader2 className="size-3.5 animate-spin" />
                    <span>מחשב ניתוח מלא…</span>
                  </span>
                )}
              </div>

              {/* 4 Metric Cards (DESIGN §5.3) */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Card className="border shadow-xs">
                  <CardContent className="p-3.5">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>בטא (SPY)</span>
                      <MetricInfoDialog
                        title="בטא (מול SPY)"
                        formula="β = Cov(R_p, R_SPY) / Var(R_SPY)"
                        explanation="מודדת את רגישות התיק לתנודות מדד S&P 500. מעל 1 = תנודתי יותר מהשוק."
                      />
                    </div>
                    <div className="ltr-num mt-1.5 text-xl font-semibold">
                      {analytics?.betaSpy !== null && analytics?.betaSpy !== undefined
                        ? analytics.betaSpy.toFixed(2)
                        : "—"}
                    </div>
                    {analytics?.betaTa125 !== null && analytics?.betaTa125 !== undefined && (
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        ת&quot;א 125: <span className="ltr-num">{analytics.betaTa125.toFixed(2)}</span>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card className="border shadow-xs">
                  <CardContent className="p-3.5">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>תנודתיות</span>
                      <MetricInfoDialog
                        title="תנודתיות שנתית"
                        formula="σ = StdDev(R_daily) × √252"
                        explanation="סטיית התקן השנתית של התיק בהשוואה לתנודתיות של SPY."
                      />
                    </div>
                    <div className="ltr-num mt-1.5 text-xl font-semibold">
                      {analytics?.annualizedVolatility !== null &&
                      analytics?.annualizedVolatility !== undefined
                        ? `${(analytics.annualizedVolatility * 100).toFixed(1)}%`
                        : "—"}
                    </div>
                    {analytics?.spyVolatility !== null && analytics?.spyVolatility !== undefined && (
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        מול SPY:{" "}
                        <span className="ltr-num">{(analytics.spyVolatility * 100).toFixed(1)}%</span>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card className="border shadow-xs">
                  <CardContent className="p-3.5">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>ירידה מקסימלית</span>
                      <MetricInfoDialog
                        title="ירידה מקסימלית (Max Drawdown)"
                        formula="MDD = min_t (Wealth_t / Peak_t − 1)"
                        explanation="הירידה החדה ביותר משיא לשפל שהתיק חווה במהלך התקופה."
                      />
                    </div>
                    <div className="ltr-num mt-1.5 text-xl font-semibold text-loss">
                      {analytics?.maxDrawdown !== null && analytics?.maxDrawdown !== undefined
                        ? `${(analytics.maxDrawdown * 100).toFixed(1)}%`
                        : "—"}
                    </div>
                  </CardContent>
                </Card>

                <Card className="border shadow-xs">
                  <CardContent className="p-3.5">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>שארפ</span>
                      <MetricInfoDialog
                        title="יחס שארפ (Sharpe)"
                        formula="(R_annual − R_f) / σ_annual  (R_f = ^IRX)"
                        explanation="תשואה עודפת מעל אג״ח ממשלתי אמריקאי ל-3 חודשים (^IRX) לכל יחידת סיכון."
                      />
                    </div>
                    <div className="ltr-num mt-1.5 text-xl font-semibold">
                      {analytics?.sharpeRatio !== null && analytics?.sharpeRatio !== undefined
                        ? analytics.sharpeRatio.toFixed(2)
                        : "—"}
                    </div>
                    {analytics && (
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        ריבית ^IRX:{" "}
                        <span className="ltr-num">{(analytics.riskFreeRate * 100).toFixed(2)}%</span>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* 6-Factor Regression Bars (DESIGN §5.3 & PRD §7) */}
              {analytics?.factors && (
                <Card className="border shadow-xs">
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between">
                      <CardTitle className="flex items-center gap-2 text-base">
                        <span>מודל פאקטורים (רגרסיה מרובה)</span>
                        <MetricInfoDialog
                          title="מודל פאקטורים (OLS)"
                          formula="R_p = α + β_1·SPY + β_2·(IWM−SPY) + β_3·(IVE−IVW) + β_4·(MTUM−SPY) + β_5·(QUAL−SPY) + β_6·(USMV−SPY)"
                          explanation="בודק אילו גורמי שוק מסבירים את תנועות התיק. פס סגול = חשיפה חיובית, פס אפור = חשיפה שלילית."
                        />
                      </CardTitle>
                      <span className="ltr-num text-xs text-muted-foreground">
                        n = {analytics.factors.observations}
                      </span>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {analytics.factors.loadings.map((f) => {
                      const pct = Math.min(100, (Math.abs(f.beta) / maxFactorAbs) * 100);
                      const isPos = f.beta >= 0;
                      return (
                        <div
                          key={f.key}
                          className="grid grid-cols-[120px_1fr_54px] items-center gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-medium">{f.label}</div>
                            <div className="ltr-num text-start text-[10px] text-muted-foreground">
                              {f.formulaLabel}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 items-center" dir="ltr">
                            <div className="flex justify-end border-e border-border pe-1">
                              {!isPos && (
                                <div
                                  className="h-3 rounded-s bg-muted-foreground/45"
                                  style={{ width: `${pct}%` }}
                                />
                              )}
                            </div>
                            <div className="flex justify-start ps-1">
                              {isPos && (
                                <div
                                  className="h-3 rounded-e bg-primary"
                                  style={{ width: `${pct}%` }}
                                />
                              )}
                            </div>
                          </div>

                          <div className="ltr-num text-end font-semibold">
                            {f.beta >= 0 ? `+${f.beta.toFixed(2)}` : `−${Math.abs(f.beta).toFixed(2)}`}
                          </div>
                        </div>
                      );
                    })}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs">
                      <div className="flex flex-wrap gap-4">
                        <span>
                          <strong className="ltr-num">R²:</strong>{" "}
                          <span className="ltr-num font-semibold">
                            {(analytics.factors.rSquared * 100).toFixed(0)}%
                          </span>
                        </span>
                        <span>
                          <strong>אלפא שנתית:</strong>{" "}
                          <span className="ltr-num font-semibold">
                            {formatPercent(analytics.factors.alphaAnnualized)}
                          </span>
                        </span>
                      </div>

                      {analytics.factors.lowR2Warning && (
                        <Badge variant="outline" className="gap-1 border-amber-500/40 text-amber-700 dark:text-amber-300">
                          <AlertTriangle className="size-3" />
                          <span>R² נמוך — התיק זז בעיקר מסיכון ייחודי למניות</span>
                        </Badge>
                      )}
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Risk Contributions ("מי מוסיף הכי הרבה סיכון", DESIGN §5.3) */}
              {analytics && analytics.riskContributions.length > 0 && (
                <Card className="border shadow-xs">
                  <CardHeader className="pb-2">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <ShieldAlert className="size-4 text-primary" />
                      <span>מי מוסיף הכי הרבה סיכון</span>
                      <MetricInfoDialog
                        title="תרומה לסיכון התיק"
                        formula="RC_i = w_i · (Σw)_i / (wᵀ Σ w)"
                        explanation="מחשב לפי מטריצת השונויות כמה אחוז מהסיכון הכולל של התיק מגיע מכל מניה (בניגוד למשקל הכספי שלה)."
                      />
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2.5">
                    {analytics.riskContributions.map((rc) => (
                      <div key={rc.symbol} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="ltr-num font-semibold">{rc.symbol}</span>
                            <span className="text-muted-foreground">
                              משקל <span className="ltr-num">{rc.weight.toFixed(0)}%</span>
                            </span>
                          </div>
                          <span className="ltr-num font-semibold">
                            {rc.riskShare.toFixed(1)}% מהסיכון
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${Math.max(0, Math.min(100, rc.riskShare))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}

              {/* Exposures & Effective Stock Count */}
              {analytics && (
                <Card className="border shadow-xs">
                  <CardContent className="space-y-3 p-4 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-muted-foreground">מספר מניות אפקטיבי</span>
                      <span className="ltr-num text-base font-semibold">
                        {analytics.effectiveStockCount.toFixed(1)}
                      </span>
                    </div>

                    {analytics.sectors.length > 0 && (
                      <div className="space-y-1.5 border-t pt-3">
                        <div className="font-medium text-muted-foreground">סקטורים</div>
                        <div className="flex flex-wrap gap-1.5">
                          {analytics.sectors.map((s) => (
                            <Badge key={s.label} variant="secondary" className="gap-1 font-normal">
                              <span>{s.label}</span>
                              <span className="ltr-num font-semibold">{s.weight.toFixed(0)}%</span>
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}

                    {analytics.countries.length > 0 && (
                      <div className="space-y-1.5 border-t pt-3">
                        <div className="font-medium text-muted-foreground">מדינות ומטבעות</div>
                        <div className="flex flex-wrap gap-1.5">
                          {analytics.countries.map((c) => (
                            <Badge key={c.label} variant="outline" className="gap-1 font-normal">
                              <span>{c.label}</span>
                              <span className="ltr-num font-semibold">{c.weight.toFixed(0)}%</span>
                            </Badge>
                          ))}
                          {analytics.currencies.map((c) => (
                            <Badge key={c.label} variant="secondary" className="gap-1 font-normal">
                              <span>{c.label}</span>
                              <span className="ltr-num font-semibold">{c.weight.toFixed(0)}%</span>
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}
            </>
          )}
        </TabsContent>

        {/* Trade Journal Tab for Active Daily Trader (Steph / active_bot) */}
        {isActiveBot && (
          <TabsContent value="journal" className="space-y-4">
            {!canViewHoldings ? (
              <Card className="border shadow-xs">
                <CardContent className="flex flex-col items-center gap-2 p-8 text-center text-sm text-muted-foreground">
                  <EyeOff className="size-5" />
                  <p>יומן המסחר ייחשף לאחר שעת הנעילה.</p>
                </CardContent>
              </Card>
            ) : (
              <>
                {/* Summary strip */}
                <div className="grid grid-cols-3 gap-3">
                  <Card className="border shadow-xs">
                    <CardContent className="p-3.5">
                      <div className="text-xs text-muted-foreground">ימי תיעוד</div>
                      <div className="ltr-num mt-1 text-xl font-semibold">
                        {sortedRebalances.length}
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="border shadow-xs">
                    <CardContent className="p-3.5">
                      <div className="text-xs text-muted-foreground">ימי שינוי</div>
                      <div className="ltr-num mt-1 text-xl font-semibold">
                        {daysWithTrades}
                      </div>
                    </CardContent>
                  </Card>

                  <Card className="border shadow-xs">
                    <CardContent className="p-3.5">
                      <div className="text-xs text-muted-foreground">תחלופה כוללת</div>
                      <div className="ltr-num mt-1 text-xl font-semibold">
                        {totalTurnover.toFixed(0)}%
                      </div>
                    </CardContent>
                  </Card>
                </div>

                {sortedRebalances.length === 0 ? (
                  <Card className="border shadow-xs">
                    <CardContent className="p-8 text-center text-sm text-muted-foreground">
                      טרם תועדו עסקאות או מחשבות יומיות ביומן המסחר.
                    </CardContent>
                  </Card>
                ) : (
                  <div className="space-y-3">
                    {sortedRebalances.map((item) => {
                      const diffs = Array.isArray(item.trades_diff) ? item.trades_diff : [];
                      const turnoverNum = Number(item.turnover ?? 0);
                      return (
                        <Card key={item.id} className="border shadow-xs">
                          <CardContent className="space-y-3 p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="ltr-num text-xs font-semibold text-muted-foreground">
                                {formatDateIL(`${item.effective_date}T12:00:00Z`)}
                              </span>
                              {diffs.length === 0 ? (
                                <Badge variant="secondary" className="text-[11px] font-normal">
                                  ללא שינוי בתיק
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="ltr-num border-primary/30 text-[11px] text-primary"
                                >
                                  תחלופה {turnoverNum.toFixed(0)}%
                                </Badge>
                              )}
                            </div>

                            {/* Daily thought / rationale */}
                            {item.note && (
                              <p
                                dir="auto"
                                className="whitespace-pre-wrap text-sm leading-relaxed text-foreground"
                              >
                                {item.note}
                              </p>
                            )}

                            {/* Color-coded trade diff chips */}
                            {diffs.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 border-t pt-2.5">
                                {diffs.map((d) => {
                                  const isBuyOrInc =
                                    d.action === "buy" || d.action === "increase";
                                  const label =
                                    d.action === "buy"
                                      ? `+ ${d.symbol} ${d.newWeight}%`
                                      : d.action === "sell"
                                        ? `− ${d.symbol}`
                                        : d.action === "increase"
                                          ? `↑ ${d.symbol} ${d.prevWeight}%→${d.newWeight}%`
                                          : `↓ ${d.symbol} ${d.prevWeight}%→${d.newWeight}%`;

                                  return (
                                    <span
                                      key={`${d.symbol}-${d.action}`}
                                      className={cn(
                                        "ltr-num inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium",
                                        isBuyOrInc
                                          ? "border-gain/30 bg-gain/10 text-gain"
                                          : "border-loss/30 bg-loss/10 text-loss",
                                      )}
                                    >
                                      {label}
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
