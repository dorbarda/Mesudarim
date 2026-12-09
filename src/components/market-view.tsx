"use client";

import { useState } from "react";
import { Activity, BarChart3, Flame, Grid3x3 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ReturnBadge } from "@/components/return-badge";
import { formatDateTimeIL, formatPercent } from "@/lib/format";
import type { MarketOverviewData } from "@/lib/market";
import type { StockSummaryRow } from "@/lib/competition";
import { cn } from "@/lib/utils";

interface MarketViewProps {
  market: MarketOverviewData;
  movers: StockSummaryRow[];
  showMovers: boolean;
}

function formatIndexPrice(price: number | null, symbol: string, isBondYield: boolean): string {
  if (price === null || !Number.isFinite(price)) return "—";
  if (isBondYield) return `${price.toFixed(2)}%`;
  if (symbol === "USDILS=X") return `₪${price.toFixed(3)}`;
  if (symbol === "BTC-USD") {
    return `$${Math.round(price).toLocaleString("en-US")}`;
  }
  if (price >= 1000) {
    return price.toLocaleString("en-US", { maximumFractionDigits: 1 });
  }
  return price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatBps(bps: number | null): string {
  if (bps === null) return "—";
  if (bps === 0) return "0 נ\"ב";
  const sign = bps > 0 ? "+" : "−";
  return `${sign}${Math.abs(bps)} נ"ב`;
}

function heatmapTone(val: number | null): string {
  if (val === null) return "bg-muted/50 text-muted-foreground border-border";
  if (val >= 0.025) return "bg-emerald-600/20 text-emerald-900 dark:text-emerald-200 border-emerald-600/30";
  if (val >= 0.005) return "bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/25";
  if (val > -0.005) return "bg-muted/60 text-foreground border-border";
  if (val > -0.025) return "bg-rose-500/12 text-rose-800 dark:text-rose-300 border-rose-500/25";
  return "bg-rose-600/20 text-rose-900 dark:text-rose-200 border-rose-600/30";
}

export function MarketView({ market, movers, showMovers }: MarketViewProps) {
  const [sectorWindow, setSectorWindow] = useState<"daily" | "ytd">("daily");

  const maxAbsFactor = Math.max(
    0.02,
    ...market.factors.map((f) => Math.abs(f.oneMonthExcess ?? 0)),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">מצב שוק</h1>
          <p className="text-xs text-muted-foreground">
            מדדים, ריבית, מטבע, 11 סקטורים ופאקטורים · עודכן {formatDateTimeIL(market.fetchedAt)}
          </p>
        </div>
      </div>

      {/* 1. 11 KPI Cards (DESIGN §5.5) */}
      <section aria-label="מדדים, מטבע, ריבית וסחורות" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
        {market.indices.map((item) => (
          <Card key={item.symbol} className="border shadow-xs">
            <CardContent className="space-y-1.5 p-3.5">
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-xs font-medium text-muted-foreground">
                  {item.hebrewName}
                </span>
                <span className="ltr-num text-[10px] text-muted-foreground/80">
                  {item.symbol}
                </span>
              </div>
              <div className="ltr-num text-lg font-semibold tracking-tight">
                {formatIndexPrice(item.price, item.symbol, item.isBondYield)}
              </div>
              <div className="flex items-center justify-between gap-1 pt-0.5 text-[11px]">
                {item.isBondYield ? (
                  <>
                    <span
                      className={cn(
                        "ltr-num font-medium",
                        item.dailyChange && item.dailyChange > 0
                          ? "text-loss"
                          : item.dailyChange && item.dailyChange < 0
                            ? "text-gain"
                            : "text-muted-foreground",
                      )}
                    >
                      {formatBps(item.dailyChange)}
                    </span>
                    <span className="ltr-num text-muted-foreground">
                      YTD {formatBps(item.ytdChange)}
                    </span>
                  </>
                ) : (
                  <>
                    <ReturnBadge value={item.dailyChange} size="sm" showArrow={true} />
                    <span className="ltr-num text-muted-foreground">
                      YTD{" "}
                      {item.ytdChange !== null ? formatPercent(item.ytdChange) : "—"}
                    </span>
                  </>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </section>

      {/* 2. 11-Sector Heatmap (DESIGN §5.5) */}
      <Card className="border shadow-xs">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Grid3x3 className="size-4 text-primary" />
            <span>מפת חום – 11 סקטורים</span>
          </CardTitle>
          <div className="inline-flex rounded-lg border bg-muted/60 p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setSectorWindow("daily")}
              className={cn(
                "rounded-md px-2.5 py-1 transition-colors",
                sectorWindow === "daily"
                  ? "bg-card text-primary shadow-2xs"
                  : "text-muted-foreground",
              )}
            >
              יומי
            </button>
            <button
              type="button"
              onClick={() => setSectorWindow("ytd")}
              className={cn(
                "rounded-md px-2.5 py-1 transition-colors",
                sectorWindow === "ytd"
                  ? "bg-card text-primary shadow-2xs"
                  : "text-muted-foreground",
              )}
            >
              מתחילת השנה
            </button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {[...market.sectors]
              .sort((a, b) => {
                const va = sectorWindow === "daily" ? a.dailyChange : a.ytdChange;
                const vb = sectorWindow === "daily" ? b.dailyChange : b.ytdChange;
                return (vb ?? -Infinity) - (va ?? -Infinity);
              })
              .map((sec) => {
                const val = sectorWindow === "daily" ? sec.dailyChange : sec.ytdChange;
                return (
                  <div
                    key={sec.symbol}
                    className={cn(
                      "flex flex-col justify-between rounded-lg border p-3 transition-colors",
                      heatmapTone(val),
                    )}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-semibold">{sec.hebrewName}</span>
                      <span className="ltr-num text-[10px] opacity-75">{sec.symbol}</span>
                    </div>
                    <div className="ltr-num mt-2 text-base font-semibold">
                      {val !== null ? formatPercent(val) : "—"}
                    </div>
                  </div>
                );
              })}
          </div>
        </CardContent>
      </Card>

      {/* 3. Factor Excess Returns (1-month, DESIGN §5.5) */}
      <Card className="border shadow-xs">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <BarChart3 className="size-4 text-primary" />
            <span>ביצועי פאקטורים (חודש אחרון, תשואה עודפת)</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {market.factors.map((f) => {
            const val = f.oneMonthExcess;
            const widthPct =
              val !== null ? Math.min(100, (Math.abs(val) / maxAbsFactor) * 100) : 0;
            const isPos = val !== null && val >= 0;

            return (
              <div key={f.key} className="grid grid-cols-[120px_1fr_70px] items-center gap-3 text-xs">
                <div className="min-w-0">
                  <div className="truncate font-medium">{f.label}</div>
                  <div className="ltr-num text-start text-[10px] text-muted-foreground">
                    {f.formulaLabel}
                  </div>
                </div>

                {/* Centered zero-axis bar (LTR geometry per DESIGN §5.9) */}
                <div className="grid grid-cols-2 items-center" dir="ltr">
                  <div className="flex justify-end border-e border-border pe-1">
                    {!isPos && val !== null && (
                      <div
                        className="h-3 rounded-s bg-muted-foreground/45"
                        style={{ width: `${widthPct}%` }}
                      />
                    )}
                  </div>
                  <div className="flex justify-start ps-1">
                    {isPos && val !== null && (
                      <div
                        className="h-3 rounded-e bg-primary"
                        style={{ width: `${widthPct}%` }}
                      />
                    )}
                  </div>
                </div>

                <div className="text-end">
                  <ReturnBadge value={val} size="sm" showArrow={false} />
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* 4. Competition Stocks Movers Today (DESIGN §5.5) */}
      <Card className="border shadow-xs">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Flame className="size-4 text-primary" />
            <span>מניות התחרות שזזו היום</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!showMovers ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Activity className="size-4" />
              <span>יוצג כאן מיד לאחר נעילת התיקים וחשיפת הבחירות.</span>
            </div>
          ) : movers.length === 0 ? (
            <p className="text-xs text-muted-foreground">אין נתוני תנועה יומית זמינים עדיין.</p>
          ) : (
            <div className="divide-y rounded-lg border">
              {movers.map((m) => (
                <div
                  key={m.symbol}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="ltr-num text-sm font-semibold">{m.symbol}</span>
                      <span className="truncate text-xs text-muted-foreground max-w-[160px]">
                        {m.name}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      {m.holders.map((h) => (
                        <Badge key={h.participantId} variant="secondary" className="h-4 px-1.5 text-[10px] font-normal">
                          {h.name}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <ReturnBadge value={m.dailyChange} size="md" showArrow={true} />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
