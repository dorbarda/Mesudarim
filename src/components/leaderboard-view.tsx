"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Copy,
  LineChart as LineChartIcon,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { toast } from "sonner";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ReturnBadge } from "@/components/return-badge";
import { formatDateTimeIL, formatPercent } from "@/lib/format";
import { generateWhatsappSummary } from "@/lib/whatsapp";
import type {
  LeaderboardEntry,
  LeaderboardHighlights,
  SnapshotSeriesPoint,
} from "@/lib/competition";
import { cn } from "@/lib/utils";

type ViewMode = "total" | "h1" | "h2" | "ils";

interface LeaderboardViewProps {
  year: number;
  entries: LeaderboardEntry[];
  highlights: LeaderboardHighlights;
  chartSeries: SnapshotSeriesPoint[];
  lastUpdatedAt: string | null;
}

const LINE_COLORS = [
  "#4f46e5",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#ec4899",
  "#8b5cf6",
  "#14b8a6",
  "#f97316",
];

function getMetricForMode(entry: LeaderboardEntry, mode: ViewMode): number | null {
  switch (mode) {
    case "h1":
      return entry.h1Return;
    case "h2":
      return entry.h2Return;
    case "ils":
      return entry.ilsReturn;
    default:
      return entry.totalReturn;
  }
}

export function LeaderboardView({
  year,
  entries,
  highlights,
  chartSeries,
  lastUpdatedAt,
}: LeaderboardViewProps) {
  const [mode, setMode] = useState<ViewMode>("total");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [visibleChartIds, setVisibleChartIds] = useState<string[]>(() =>
    entries
      .filter((e) => e.rank === 1 || e.rank === 2 || e.rank === 3 || e.isMe || e.name === "SPY")
      .slice(0, 5)
      .map((e) => e.id),
  );

  const sortedEntries = useMemo(() => {
    return [...entries].sort(
      (a, b) =>
        (getMetricForMode(b, mode) ?? -Infinity) -
        (getMetricForMode(a, mode) ?? -Infinity),
    );
  }, [entries, mode]);

  function toggleChartSeries(id: string) {
    setVisibleChartIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  async function handleCopyWhatsapp() {
    const text = generateWhatsappSummary({
      year,
      asOfDate: lastUpdatedAt ?? new Date(),
      entries,
      highlights,
      siteUrl: typeof window !== "undefined" ? window.location.origin : undefined,
    });
    try {
      await navigator.clipboard.writeText(text);
      toast.success("סיכום שבועי לוואטסאפ הועתק ללוח!");
    } catch {
      toast.error("לא הצלחנו להעתיק ללוח");
    }
  }

  return (
    <div className="space-y-5">
      {/* Top Header & Mode Switcher (DESIGN §5.1) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">מסודרים {year}</h1>
          {lastUpdatedAt && (
            <p className="text-xs text-muted-foreground">
              עודכן לאחרונה: {formatDateTimeIL(lastUpdatedAt)}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopyWhatsapp}
            className="gap-1.5 text-xs"
          >
            <Copy className="size-3.5" />
            <span>סיכום לוואטסאפ</span>
          </Button>

          <div
            role="tablist"
            aria-label="מצב תצוגת תשואה"
            className="inline-flex rounded-lg border bg-muted/60 p-0.5 text-xs font-medium"
          >
          {(
            [
              { id: "total", label: "כולל" },
              { id: "h1", label: "H1" },
              { id: "h2", label: "H2" },
              { id: "ils", label: "₪" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={mode === tab.id}
              onClick={() => setMode(tab.id)}
              className={cn(
                "rounded-md px-3 py-1.5 transition-colors",
                mode === tab.id
                  ? "bg-card text-primary shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </button>
          ))}
          </div>
        </div>
      </div>

      {/* Leaderboard Table / Expandable Rows (DESIGN §5.1) */}
      <Card className="border shadow-xs">
        <div className="hidden border-b bg-muted/30 px-4 py-2 text-xs font-medium text-muted-foreground sm:grid sm:grid-cols-[56px_1fr_190px_110px_96px_28px] sm:items-center sm:gap-3">
          <span>מקום</span>
          <span>מתמודד</span>
          <span>מניות מובילות</span>
          <span className="text-end">תשואה</span>
          <span className="text-end">שינוי יומי</span>
          <span />
        </div>

        <CardContent className="divide-y p-0">
          {sortedEntries.map((entry) => {
            const isBenchmark = entry.kind === "benchmark";
            const isExpanded = !isBenchmark && expandedId === entry.id;
            const mainValue = getMetricForMode(entry, mode);
            const activeHoldings =
              mode === "h2" && entry.h2Holdings.length > 0
                ? entry.h2Holdings
                : entry.h1Holdings;

            return (
              <div
                key={entry.id}
                className={cn(
                  isBenchmark && "bg-muted/35 text-muted-foreground",
                  entry.isMe && !isBenchmark && "bg-primary/[0.03]",
                )}
              >
                <div
                  role={isBenchmark ? undefined : "button"}
                  tabIndex={isBenchmark ? undefined : 0}
                  onClick={() => {
                    if (!isBenchmark) {
                      setExpandedId(isExpanded ? null : entry.id);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (!isBenchmark && (e.key === "Enter" || e.key === " ")) {
                      e.preventDefault();
                      setExpandedId(isExpanded ? null : entry.id);
                    }
                  }}
                  className={cn(
                    "grid grid-cols-[44px_1fr_auto_20px] items-center gap-2.5 px-3 py-3 sm:grid-cols-[56px_1fr_190px_110px_96px_28px] sm:gap-3 sm:px-4",
                    !isBenchmark && "cursor-pointer transition-colors hover:bg-muted/40",
                  )}
                >
                  {/* Rank box + rank delta */}
                  <div className="flex flex-col items-center justify-center gap-0.5">
                    {isBenchmark ? (
                      <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                        מדד
                      </Badge>
                    ) : (
                      <>
                        <div
                          className={cn(
                            "ltr-num flex size-8 items-center justify-center rounded-lg text-sm font-semibold",
                            entry.rank === 1
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted text-foreground",
                          )}
                        >
                          {entry.rank ?? "—"}
                        </div>
                        <span
                          className={cn(
                            "ltr-num text-[10px] font-medium leading-none",
                            entry.rankDelta && entry.rankDelta > 0
                              ? "text-gain"
                              : entry.rankDelta && entry.rankDelta < 0
                                ? "text-loss"
                                : "text-muted-foreground",
                          )}
                        >
                          {entry.rankDelta && entry.rankDelta > 0
                            ? `▲${entry.rankDelta}`
                            : entry.rankDelta && entry.rankDelta < 0
                              ? `▼${Math.abs(entry.rankDelta)}`
                              : "–"}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Name (+ mobile top-3 chips) */}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {isBenchmark ? (
                        <span className="ltr-num truncate text-sm font-semibold">
                          {entry.name}
                        </span>
                      ) : (
                        <Link
                          href={`/participants/${entry.id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="truncate text-sm font-semibold hover:text-primary hover:underline"
                        >
                          {entry.name}
                        </Link>
                      )}
                      {entry.isMe && (
                        <Badge
                          variant="outline"
                          className="h-4 border-primary/40 px-1.5 text-[10px] text-primary"
                        >
                          אני
                        </Badge>
                      )}
                      {entry.kind === "bot" && (
                        <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                          בוט
                        </Badge>
                      )}
                      {entry.kind === "active_bot" && (
                        <Badge
                          variant="outline"
                          className="h-4 border-primary/40 bg-primary/10 px-1.5 text-[10px] text-primary"
                        >
                          סוחר יומי · AI
                        </Badge>
                      )}
                    </div>

                    {/* Top 3 holding chips on mobile */}
                    {!isBenchmark && entry.top3Symbols.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1 sm:hidden">
                        {entry.top3Symbols.map((sym) => (
                          <span
                            key={sym}
                            className="ltr-num rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
                          >
                            {sym}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Top 3 holding chips on desktop */}
                  <div className="hidden flex-wrap gap-1 sm:flex">
                    {!isBenchmark &&
                      entry.top3Symbols.map((sym) => (
                        <span
                          key={sym}
                          className="ltr-num rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground"
                        >
                          {sym}
                        </span>
                      ))}
                  </div>

                  {/* Hero Return (+ mobile daily change stacked below) */}
                  <div className="text-end">
                    <ReturnBadge value={mainValue} size="md" showArrow={false} />
                    <div className="mt-0.5 text-[11px] sm:hidden">
                      {entry.dailyChange !== null ? (
                        <span
                          className={cn(
                            "ltr-num",
                            entry.dailyChange > 0
                              ? "text-gain"
                              : entry.dailyChange < 0
                                ? "text-loss"
                                : "text-muted-foreground",
                          )}
                        >
                          {formatPercent(entry.dailyChange)} היום
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </div>
                  </div>

                  {/* Desktop daily change column */}
                  <div className="hidden text-end sm:block">
                    <ReturnBadge value={entry.dailyChange} size="sm" showArrow={true} />
                  </div>

                  {/* Expand chevron */}
                  <div className="flex justify-end text-muted-foreground">
                    {!isBenchmark &&
                      (isExpanded ? (
                        <ChevronUp className="size-4" />
                      ) : (
                        <ChevronDown className="size-4" />
                      ))}
                  </div>
                </div>

                {/* Expanded holdings breakdown table (DESIGN §5.1) */}
                {isExpanded && (
                  <div className="border-t bg-muted/25 px-3 py-3 sm:px-5">
                    {activeHoldings.length === 0 ? (
                      <p className="text-xs text-muted-foreground">אין מניות להצגה בתיק זה.</p>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="overflow-x-auto rounded-lg border bg-card">
                          <table className="w-full text-xs">
                            <thead className="border-b bg-muted/40 text-muted-foreground">
                              <tr>
                                <th className="px-3 py-2 text-start font-medium">מניה</th>
                                <th className="px-2 py-2 text-end font-medium">משקל</th>
                                <th className="px-2 py-2 text-end font-medium">תשואה</th>
                                <th className="px-3 py-2 text-end font-medium">תרומה</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y">
                              {activeHoldings.map((h) => (
                                <tr key={h.symbol}>
                                  <td className="px-3 py-2">
                                    <div className="flex items-center gap-1.5">
                                      <span className="ltr-num font-semibold">{h.symbol}</span>
                                      <span className="hidden truncate text-muted-foreground sm:inline max-w-[160px]">
                                        {h.name}
                                      </span>
                                      {h.delisted && (
                                        <Badge variant="outline" className="h-4 px-1 text-[9px]">
                                          מוקפא
                                        </Badge>
                                      )}
                                    </div>
                                  </td>
                                  <td className="ltr-num px-2 py-2 text-end text-muted-foreground">
                                    {h.weight}%
                                  </td>
                                  <td className="px-2 py-2 text-end">
                                    <ReturnBadge value={h.stockReturn} size="sm" showArrow={false} />
                                  </td>
                                  <td className="px-3 py-2 text-end">
                                    <ReturnBadge value={h.contribution} size="sm" showArrow={false} />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot className="border-t bg-muted/30 font-semibold">
                              <tr>
                                <td className="px-3 py-2" colSpan={3}>
                                  סה&quot;כ תיק
                                </td>
                                <td className="px-3 py-2 text-end">
                                  <ReturnBadge
                                    value={mode === "h2" ? entry.h2Return : entry.h1Return}
                                    size="sm"
                                    showArrow={false}
                                  />
                                </td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>

                        <div className="flex justify-end">
                          <Link
                            href={`/participants/${entry.id}`}
                            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                          >
                            <span>לדף המשתתף והניתוח המלא</span>
                            <ArrowLeft className="size-3.5" />
                          </Link>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Performance Over Time Chart (LTR axes per DESIGN §5.9) */}
      {chartSeries.length >= 2 && (
        <Card className="border shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <LineChartIcon className="size-4 text-primary" />
              <span>גרף תשואה לאורך השנה</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {entries.map((e, idx) => {
                const active = visibleChartIds.includes(e.id);
                const color =
                  e.kind === "benchmark"
                    ? "#94a3b8"
                    : LINE_COLORS[idx % LINE_COLORS.length];
                return (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => toggleChartSeries(e.id)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors",
                      active
                        ? "border-primary/40 bg-card font-medium text-foreground"
                        : "bg-muted/40 text-muted-foreground opacity-60",
                    )}
                  >
                    <span
                      className="size-2 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    <span>{e.name}</span>
                  </button>
                );
              })}
            </div>

            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartSeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v: string) => v.slice(5)}
                  />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    tickFormatter={(v: number) => `${v}%`}
                    width={46}
                  />
                  <Tooltip
                    formatter={(value, name) => {
                      const entry = entries.find((e) => e.id === name);
                      return [`${Number(value).toFixed(2)}%`, entry?.name ?? String(name)];
                    }}
                  />
                  {entries
                    .filter((e) => visibleChartIds.includes(e.id))
                    .map((e, idx) => (
                      <Line
                        key={e.id}
                        type="monotone"
                        dataKey={e.id}
                        name={e.id}
                        stroke={
                          e.kind === "benchmark"
                            ? "#94a3b8"
                            : LINE_COLORS[idx % LINE_COLORS.length]
                        }
                        strokeWidth={e.isMe ? 2.5 : e.kind === "benchmark" ? 1.5 : 2}
                        strokeDasharray={e.kind === "benchmark" ? "4 4" : undefined}
                        dot={false}
                      />
                    ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Highlights: Best Stock, Worst Stock & Top 5 (PRD §6.1) */}
      {(highlights.bestStock || highlights.top5Stocks.length > 0) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {highlights.bestStock && (
            <Card className="border shadow-xs">
              <CardContent className="flex items-center justify-between p-4">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <TrendingUp className="size-3.5 text-gain" />
                    <span>המניה הכי טובה</span>
                  </div>
                  <div className="ltr-num text-base font-semibold">
                    {highlights.bestStock.symbol}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {highlights.bestStock.holders.map((h) => h.name).join(", ")}
                  </div>
                </div>
                <ReturnBadge value={highlights.bestStock.stockReturn} size="lg" />
              </CardContent>
            </Card>
          )}

          {highlights.worstStock && highlights.worstStock.symbol !== highlights.bestStock?.symbol && (
            <Card className="border shadow-xs">
              <CardContent className="flex items-center justify-between p-4">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <TrendingDown className="size-3.5 text-loss" />
                    <span>המניה הכי חלשה</span>
                  </div>
                  <div className="ltr-num text-base font-semibold">
                    {highlights.worstStock.symbol}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {highlights.worstStock.holders.map((h) => h.name).join(", ")}
                  </div>
                </div>
                <ReturnBadge value={highlights.worstStock.stockReturn} size="lg" />
              </CardContent>
            </Card>
          )}

          {highlights.top5Stocks.length > 0 && (
            <Card className="border shadow-xs sm:col-span-2">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-semibold">טופ 5 מניות בתחרות</CardTitle>
                <Link
                  href="/stocks"
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  <span>כל המניות</span>
                  <ArrowLeft className="size-3.5" />
                </Link>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {highlights.top5Stocks.map((s) => (
                  <div
                    key={s.symbol}
                    className="inline-flex items-center gap-2 rounded-lg border bg-muted/30 px-3 py-1.5 text-xs"
                  >
                    <span className="ltr-num font-semibold">{s.symbol}</span>
                    <ReturnBadge value={s.stockReturn} size="sm" showArrow={false} />
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
