"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { ReturnBadge } from "@/components/return-badge";
import { formatPrice } from "@/lib/format";
import type { StockSummaryRow } from "@/lib/competition";
import { cn } from "@/lib/utils";

type MarketFilter = "ALL" | "US" | "IL" | "CRYPTO";
type SortBy = "return" | "holders";

interface AllStocksViewProps {
  stocks: StockSummaryRow[];
}

export function AllStocksView({ stocks }: AllStocksViewProps) {
  const [filter, setFilter] = useState<MarketFilter>("ALL");
  const [sortBy, setSortBy] = useState<SortBy>("return");
  const [expandedSymbol, setExpandedSymbol] = useState<string | null>(null);

  const hasCrypto = useMemo(
    () => stocks.some((s) => s.market === "CRYPTO"),
    [stocks],
  );

  const filtered = useMemo(() => {
    const list =
      filter === "ALL" ? stocks : stocks.filter((s) => s.market === filter);

    return [...list].sort((a, b) => {
      if (sortBy === "holders") {
        if (b.holderCount !== a.holderCount) return b.holderCount - a.holderCount;
      }
      return (b.stockReturn ?? -Infinity) - (a.stockReturn ?? -Infinity);
    });
  }, [stocks, filter, sortBy]);

  const filterOptions: { id: MarketFilter; label: string }[] = [
    { id: "ALL", label: "הכל" },
    { id: "US", label: 'ארה"ב' },
    { id: "IL", label: 'ת"א' },
    ...(hasCrypto ? [{ id: "CRYPTO" as const, label: "קריפטו" }] : []),
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">כל המניות</h1>
          <p className="text-xs text-muted-foreground">
            <span className="ltr-num font-medium">{filtered.length}</span> ניירות ערך נבחרו בתחרות
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border bg-muted/60 p-0.5 text-xs font-medium">
            {filterOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={cn(
                  "rounded-md px-3 py-1.5 transition-colors",
                  filter === opt.id
                    ? "bg-card text-primary shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-lg border bg-muted/60 p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setSortBy("return")}
              className={cn(
                "rounded-md px-2.5 py-1.5 transition-colors",
                sortBy === "return"
                  ? "bg-card text-primary shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              לפי תשואה
            </button>
            <button
              type="button"
              onClick={() => setSortBy("holders")}
              className={cn(
                "rounded-md px-2.5 py-1.5 transition-colors",
                sortBy === "holders"
                  ? "bg-card text-primary shadow-2xs"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              הכי פופולריות
            </button>
          </div>
        </div>
      </div>

      <Card className="border shadow-xs">
        <CardContent className="divide-y p-0">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              אין מניות להצגה בסינון זה.
            </div>
          ) : (
            filtered.map((s) => {
              const isExpanded = expandedSymbol === s.symbol;
              return (
                <div key={s.symbol}>
                  <button
                    type="button"
                    onClick={() => setExpandedSymbol(isExpanded ? null : s.symbol)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-start transition-colors hover:bg-muted/40"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="ltr-num text-sm font-semibold">{s.symbol}</span>
                        <Badge variant="secondary" className="gap-1 px-1.5 py-0 text-[10px]">
                          <Users className="size-2.5" />
                          <span className="ltr-num">{s.holderCount}</span>
                        </Badge>
                        {s.delisted && (
                          <Badge variant="outline" className="h-4 px-1 text-[10px]">
                            מוקפא
                          </Badge>
                        )}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {s.name}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      <div className="hidden text-end text-xs text-muted-foreground sm:block">
                        {s.currentPrice !== null ? (
                          <div className="ltr-num font-medium text-foreground">
                            {formatPrice(s.currentPrice, s.currency)}
                          </div>
                        ) : null}
                        {s.entryPrice !== null ? (
                          <div className="ltr-num text-[11px]">
                            כניסה: {formatPrice(s.entryPrice, s.currency)}
                          </div>
                        ) : null}
                      </div>

                      <div className="text-end">
                        <ReturnBadge value={s.stockReturn} size="md" showArrow={false} />
                        <div className="mt-0.5 text-[11px]">
                          <ReturnBadge value={s.dailyChange} size="sm" showArrow={true} />
                        </div>
                      </div>

                      {isExpanded ? (
                        <ChevronUp className="size-4 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="size-4 text-muted-foreground" />
                      )}
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="border-t bg-muted/25 px-4 py-3">
                      <div className="mb-2 text-xs font-medium text-muted-foreground">
                        מי בחר את <span className="ltr-num">{s.symbol}</span>:
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {s.holders
                          .sort((a, b) => b.weight - a.weight)
                          .map((h) => (
                            <Link
                              key={h.participantId}
                              href={`/participants/${h.participantId}`}
                              className="inline-flex items-center gap-1.5 rounded-lg border bg-card px-2.5 py-1 text-xs transition-colors hover:border-primary/40 hover:text-primary"
                            >
                              <span className="font-medium">{h.name}</span>
                              <span className="ltr-num text-muted-foreground">
                                {h.weight}%
                              </span>
                            </Link>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
