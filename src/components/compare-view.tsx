"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpDown, GitCompare, ScatterChart as ScatterIcon, Users } from "lucide-react";
import {
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ReturnBadge } from "@/components/return-badge";
import type { CompareData, CompareParticipantRow } from "@/lib/compare";
import { cn } from "@/lib/utils";

type SortKey = "totalReturn" | "volatility" | "betaSpy" | "sharpe" | "maxDrawdown";

interface CompareViewProps {
  data: CompareData;
}

export function CompareView({ data }: CompareViewProps) {
  const [sortKey, setSortKey] = useState<SortKey>("totalReturn");
  const [sortAsc, setSortAsc] = useState(false);

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      // Lower volatility is "better", higher is better for return/sharpe/mdd
      setSortAsc(key === "volatility");
    }
  }

  const sortedRows = useMemo(() => {
    return [...data.rows].sort((a, b) => {
      const va = a[sortKey] ?? (sortAsc ? Infinity : -Infinity);
      const vb = b[sortKey] ?? (sortAsc ? Infinity : -Infinity);
      return sortAsc ? va - vb : vb - va;
    });
  }, [data.rows, sortKey, sortAsc]);

  const scatterPoints = useMemo(() => {
    return data.rows
      .filter((r) => r.volatility !== null)
      .map((r) => ({
        ...r,
        xVol: Math.round((r.volatility ?? 0) * 1000) / 10, // %
        yRet: Math.round((r.totalReturn ?? 0) * 10000) / 100, // %
      }));
  }, [data.rows]);

  const columns: { key: SortKey; label: string }[] = [
    { key: "totalReturn", label: "תשואה" },
    { key: "volatility", label: "תנודתיות" },
    { key: "betaSpy", label: "בטא" },
    { key: "sharpe", label: "שארפ" },
    { key: "maxDrawdown", label: "ירידה מקס'" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">השוואת מתמודדים</h1>
        <p className="text-xs text-muted-foreground">
          סיכון מול תשואה, טבלת מדדים להשוואה ומי הכי דומה למי
        </p>
      </div>

      {/* 1. Risk vs Return Scatter Chart (LTR axes per DESIGN §5.4 & §5.9) */}
      {scatterPoints.length > 0 && (
        <Card className="border shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <ScatterIcon className="size-4 text-primary" />
                <span>סיכון (תנודתיות) מול תשואה</span>
              </CardTitle>
              <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <span className="size-2.5 rounded-full bg-primary" /> אני
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="size-2.5 rounded-full bg-sky-500" /> מתמודדים
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="size-2.5 rounded-full bg-slate-400" /> מדדים
                </span>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 12, right: 16, bottom: 16, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.25} />
                  <XAxis
                    type="number"
                    dataKey="xVol"
                    name="תנודתיות"
                    unit="%"
                    tick={{ fontSize: 11 }}
                  />
                  <YAxis
                    type="number"
                    dataKey="yRet"
                    name="תשואה"
                    unit="%"
                    tick={{ fontSize: 11 }}
                    width={46}
                  />
                  <ZAxis range={[70, 140]} />
                  <Tooltip
                    cursor={{ strokeDasharray: "3 3" }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const p = payload[0].payload as CompareParticipantRow & {
                        xVol: number;
                        yRet: number;
                      };
                      return (
                        <div
                          dir="rtl"
                          className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md"
                        >
                          <div className="font-semibold">{p.name}</div>
                          <div className="mt-1 space-y-0.5 text-muted-foreground">
                            <div>
                              תשואה: <span className="ltr-num font-medium text-foreground">{p.yRet.toFixed(2)}%</span>
                            </div>
                            <div>
                              תנודתיות: <span className="ltr-num font-medium text-foreground">{p.xVol.toFixed(1)}%</span>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Scatter data={scatterPoints}>
                    {scatterPoints.map((pt) => (
                      <Cell
                        key={pt.id}
                        fill={
                          pt.isMe
                            ? "#4f46e5"
                            : pt.kind === "benchmark"
                              ? "#94a3b8"
                              : "#0ea5e9"
                        }
                      />
                    ))}
                  </Scatter>
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 2. Sortable Metrics Table (DESIGN §5.4) */}
      <Card className="border shadow-xs">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <GitCompare className="size-4 text-primary" />
            <span>טבלת מדדים (לחצו על כותרת למיון)</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/35 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 text-start font-medium">מתמודד</th>
                  {columns.map((col) => (
                    <th key={col.key} className="px-3 py-2.5 text-end font-medium">
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className={cn(
                          "inline-flex items-center gap-1 hover:text-foreground",
                          sortKey === col.key && "text-primary font-semibold",
                        )}
                      >
                        <span>{col.label}</span>
                        <ArrowUpDown className="size-3" />
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {sortedRows.map((row) => (
                  <tr
                    key={row.id}
                    className={cn(
                      row.kind === "benchmark" && "bg-muted/35 text-muted-foreground",
                      row.isMe && "bg-primary/[0.03]",
                    )}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        {row.kind === "benchmark" ? (
                          <>
                            <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                              מדד
                            </Badge>
                            <span className="ltr-num font-medium">{row.name}</span>
                          </>
                        ) : (
                          <Link
                            href={`/participants/${row.id}`}
                            className="font-medium hover:text-primary hover:underline"
                          >
                            {row.name}
                          </Link>
                        )}
                        {row.isMe && (
                          <Badge
                            variant="outline"
                            className="h-4 border-primary/40 px-1.5 text-[10px] text-primary"
                          >
                            אני
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-end">
                      <ReturnBadge value={row.totalReturn} size="sm" showArrow={false} />
                    </td>
                    <td className="ltr-num px-3 py-3 text-end text-xs">
                      {row.volatility !== null ? `${(row.volatility * 100).toFixed(1)}%` : "—"}
                    </td>
                    <td className="ltr-num px-3 py-3 text-end text-xs">
                      {row.betaSpy !== null ? row.betaSpy.toFixed(2) : "—"}
                    </td>
                    <td className="ltr-num px-3 py-3 text-end text-xs">
                      {row.sharpe !== null ? row.sharpe.toFixed(2) : "—"}
                    </td>
                    <td className="ltr-num px-3 py-3 text-end text-xs text-loss">
                      {row.maxDrawdown !== null ? `${(row.maxDrawdown * 100).toFixed(1)}%` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* 3. Most Similar Pairs – Correlations & Shared Stocks (DESIGN §5.4) */}
      <Card className="border shadow-xs">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Users className="size-4 text-primary" />
            <span>הכי דומים (קורלציה ומניות משותפות)</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {data.similarPairs.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              צריך לפחות שני משתתפים עם תיקים כדי להציג קורלציות.
            </p>
          ) : (
            data.similarPairs.map((pair) => (
              <div
                key={`${pair.idA}-${pair.idB}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="font-medium text-sm">
                    <Link href={`/participants/${pair.idA}`} className="hover:text-primary hover:underline">
                      {pair.nameA}
                    </Link>
                    <span className="mx-1.5 text-muted-foreground">↔</span>
                    <Link href={`/participants/${pair.idB}`} className="hover:text-primary hover:underline">
                      {pair.nameB}
                    </Link>
                  </div>
                  {pair.sharedSymbols.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-muted-foreground">מניות משותפות:</span>
                      {pair.sharedSymbols.map((sym) => (
                        <span
                          key={sym}
                          className="ltr-num rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium"
                        >
                          {sym}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-muted-foreground">אין מניות משותפות (דמיון דרך חשיפות שוק)</span>
                  )}
                </div>

                <div className="text-end">
                  <div className="ltr-num text-base font-semibold text-primary">
                    {pair.correlation.toFixed(2)}
                  </div>
                  <div className="text-[10px] text-muted-foreground">קורלציה</div>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
