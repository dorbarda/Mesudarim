"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BarChart3, Briefcase, EyeOff, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ReturnBadge } from "@/components/return-badge";
import { MetricInfoDialog } from "@/components/metric-info-dialog";
import { formatPrice } from "@/lib/format";
import type { EvaluatedHolding, LeaderboardEntry } from "@/lib/competition";
import type { ExpectedPortfolioAnalytics } from "@/lib/analytics";
import { cn } from "@/lib/utils";

interface ParticipantDetailProps {
  entry: LeaderboardEntry;
  canViewHoldings: boolean;
}

export function ParticipantDetail({
  entry,
  canViewHoldings,
}: ParticipantDetailProps) {
  const [half, setHalf] = useState<1 | 2>(entry.h2Holdings.length > 0 ? 2 : 1);
  const [analytics, setAnalytics] = useState<ExpectedPortfolioAnalytics | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);

  const holdings: EvaluatedHolding[] = half === 2 ? entry.h2Holdings : entry.h1Holdings;

  useEffect(() => {
    if (!canViewHoldings || holdings.length === 0) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoadingAnalytics(true);
      try {
        const res = await fetch("/api/portfolio/analytics", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            holdings: holdings.map((h) => ({
              symbol: h.symbol,
              weight: h.weight,
              currency: h.currency,
            })),
          }),
          signal: controller.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as { analytics: ExpectedPortfolioAnalytics };
          setAnalytics(data.analytics);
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
  }, [canViewHoldings, holdings]);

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
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-semibold">{entry.name}</h1>
                {entry.isMe && (
                  <Badge variant="outline" className="border-primary/40 text-[10px] text-primary">
                    אני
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

      {/* Tabs: תיק / ניתוח (DESIGN §5.3) */}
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
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="analytics">
          <Card className="border shadow-xs">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">ניתוח סיכון צפוי (שנה אחורה)</CardTitle>
                {loadingAnalytics && (
                  <Loader2 className="size-4 animate-spin text-muted-foreground" />
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {!canViewHoldings ? (
                <p className="text-sm text-muted-foreground">
                  הניתוח יהיה זמין לאחר הנעילה, כשהמניות ייחשפו.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <div className="rounded-lg border bg-muted/30 p-3">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>בטא (SPY)</span>
                        <MetricInfoDialog
                          title="בטא (מול SPY)"
                          formula="β = Cov(R_stock, R_SPY) / Var(R_SPY)"
                          explanation="ממוצע משוקלל של הבטא של כל מניה בתיק מול מדד S&P 500 בשנה האחרונה."
                        />
                      </div>
                      <div className="ltr-num mt-1 text-lg font-semibold">
                        {analytics?.betaSpy !== null && analytics?.betaSpy !== undefined
                          ? analytics.betaSpy.toFixed(2)
                          : "—"}
                      </div>
                      {analytics?.betaTa125 !== null && analytics?.betaTa125 !== undefined && (
                        <div className="text-[11px] text-muted-foreground">
                          מול ת&quot;א 125:{" "}
                          <span className="ltr-num">{analytics.betaTa125.toFixed(2)}</span>
                        </div>
                      )}
                    </div>

                    <div className="rounded-lg border bg-muted/30 p-3">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>תנודתיות צפויה</span>
                        <MetricInfoDialog
                          title="תנודתיות שנתית צפויה"
                          formula="σ = StdDev(R_daily) × √252"
                          explanation="סטיית התקן היומית של התיק לפי היסטוריית השנה האחרונה, במונחים שנתיים."
                        />
                      </div>
                      <div className="ltr-num mt-1 text-lg font-semibold">
                        {analytics?.annualizedVolatility !== null &&
                        analytics?.annualizedVolatility !== undefined
                          ? `${(analytics.annualizedVolatility * 100).toFixed(1)}%`
                          : "—"}
                      </div>
                    </div>

                    <div className="col-span-2 rounded-lg border bg-muted/30 p-3 sm:col-span-1">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>מספר מניות אפקטיבי</span>
                        <MetricInfoDialog
                          title="מספר מניות אפקטיבי"
                          formula="N_eff = 1 / Σ (w_i)²"
                          explanation="מודד פיזור אפקטיבי של התיק. 5 מניות שוות של 20% נותנות 5.0."
                        />
                      </div>
                      <div className="ltr-num mt-1 text-lg font-semibold">
                        {analytics ? analytics.effectiveStockCount.toFixed(1) : "—"}
                      </div>
                    </div>
                  </div>

                  {analytics && analytics.sectors.length > 0 && (
                    <div className="space-y-2 border-t pt-3">
                      <div className="text-xs font-medium text-muted-foreground">
                        חשיפה לסקטורים
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {analytics.sectors.map((s) => (
                          <Badge key={s.label} variant="secondary" className="gap-1 font-normal">
                            <span>{s.label}</span>
                            <span className="ltr-num font-semibold">{s.weight.toFixed(0)}%</span>
                          </Badge>
                        ))}
                      </div>
                    </div>
                  )}

                  <p className="rounded-lg border border-dashed bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                    ניתוח מלא (מודל פאקטורים, תרומה לסיכון, שארפ וירידה מקסימלית בפועל) ייפתח בשלב 3 לאחר 30 ימי מסחר.
                  </p>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
