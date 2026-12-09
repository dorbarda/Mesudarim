"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileEdit,
  Loader2,
  Lock,
  Plus,
  Save,
  Scale,
  Search,
  Send,
  X,
} from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { MetricInfoDialog } from "@/components/metric-info-dialog";
import { ReturnBadge } from "@/components/return-badge";
import { validatePortfolio, type Rules } from "@/lib/rules";
import {
  effectiveStockCount,
  exposureBreakdown,
  normalizeCurrencyLabel,
  translateCountry,
  translateSector,
  type ExpectedPortfolioAnalytics,
} from "@/lib/analytics";
import { formatCountdown, formatDateTimeIL, formatPrice } from "@/lib/format";
import type { InstrumentSearchResult } from "@/lib/prices";
import type { AssetType, PortfolioStatus } from "@/lib/supabase/types";
import { savePortfolioAction, type SaveHoldingInput } from "@/app/portfolio/actions";
import { cn } from "@/lib/utils";

export interface EditableHolding extends SaveHoldingInput {
  id?: string;
  stockReturn?: number | null;
}

interface PortfolioBuilderProps {
  half: 1 | 2;
  showHalfSwitcher?: boolean;
  h2Open?: boolean;
  h1HoldingsForCopy?: EditableHolding[];
  rules: Rules;
  lockAtIso: string;
  initialStatus: PortfolioStatus;
  initialHoldings: EditableHolding[];
  locked: boolean;
  configured: boolean;
  editingParticipant?: { id: string; name: string } | null;
}

const CHART_COLORS = [
  "#4f46e5",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#8b5cf6",
  "#ec4899",
  "#14b8a6",
  "#64748b",
];

const DEMO_STORAGE_KEY = "mesudarim_demo_portfolio_h1";

export function PortfolioBuilder({
  half,
  showHalfSwitcher = false,
  h2Open = false,
  h1HoldingsForCopy = [],
  rules,
  lockAtIso,
  initialStatus,
  initialHoldings,
  locked,
  configured,
  editingParticipant,
}: PortfolioBuilderProps) {
  const [holdings, setHoldings] = useState<EditableHolding[]>(initialHoldings);
  const [status, setStatus] = useState<PortfolioStatus>(initialStatus);
  const [dirty, setDirty] = useState(false);

  // Search state
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<InstrumentSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  // Live analytics state
  const [analytics, setAnalytics] = useState<ExpectedPortfolioAnalytics | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);

  // Live quotes for selected holdings
  const [quotesBySymbol, setQuotesBySymbol] = useState<
    Record<string, { price: number; dailyChange: number | null; currency: string }>
  >({});

  const [isPending, startTransition] = useTransition();

  // Restore localStorage draft in demo mode (deferred to avoid SSR hydration mismatch)
  useEffect(() => {
    if (configured || editingParticipant) return;
    const timer = setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(DEMO_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as {
            holdings?: EditableHolding[];
            status?: PortfolioStatus;
          };
          if (Array.isArray(parsed.holdings) && parsed.holdings.length > 0) {
            setHoldings(parsed.holdings);
            if (parsed.status) setStatus(parsed.status);
          }
        }
      } catch {
        // Ignore storage errors
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [configured, editingParticipant]);

  // Close search dropdown on outside click
  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  // Debounced instrument search
  useEffect(() => {
    if (!searchOpen) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `/api/instruments/search?q=${encodeURIComponent(query)}`,
          { signal: controller.signal },
        );
        if (res.ok) {
          const data = (await res.json()) as { results?: InstrumentSearchResult[] };
          setSearchResults(data.results ?? []);
        }
      } catch {
        // Ignore aborted requests
      } finally {
        setSearching(false);
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, searchOpen]);

  // Validation via shared src/lib/rules.ts (single source of truth)
  const validation = useMemo(
    () =>
      validatePortfolio(
        holdings.map((h) => ({ symbol: h.symbol, weight: h.weight })),
        rules,
      ),
    [holdings, rules],
  );

  const totalWeight = useMemo(
    () => Math.round(holdings.reduce((a, h) => a + h.weight, 0) * 100) / 100,
    [holdings],
  );

  // Instant client-side exposures & effective stock count (updates on every slider tick)
  const instantAnalytics = useMemo(() => {
    const positive = holdings.filter((h) => h.weight > 0);
    return {
      effectiveStockCount: effectiveStockCount(positive.map((h) => h.weight)),
      sectors: exposureBreakdown(
        positive.map((h) => ({ weight: h.weight, label: translateSector(h.sector) })),
      ),
      countries: exposureBreakdown(
        positive.map((h) => ({
          weight: h.weight,
          label: translateCountry(h.country, h.symbol),
        })),
      ),
      currencies: exposureBreakdown(
        positive.map((h) => ({
          weight: h.weight,
          label: normalizeCurrencyLabel(h.currency, h.symbol),
        })),
      ),
    };
  }, [holdings]);

  // Debounced historical analytics fetch (Beta & Annualized Volatility)
  const analyticsSignature = useMemo(
    () =>
      holdings
        .map((h) => `${h.symbol}:${h.weight}`)
        .sort()
        .join("|"),
    [holdings],
  );

  useEffect(() => {
    if (holdings.length === 0) {
      return;
    }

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
              sector: h.sector,
              country: h.country,
              currency: h.currency,
            })),
          }),
          signal: controller.signal,
        });
        if (res.ok) {
          const data = (await res.json()) as {
            analytics: ExpectedPortfolioAnalytics;
            enrichedHoldings?: {
              symbol: string;
              sector: string | null;
              country: string | null;
              currency: string | null;
            }[];
          };
          setAnalytics(data.analytics);
          // Backfill any newly enriched sectors/countries locally
          if (data.enrichedHoldings?.length) {
            const bySymbol = new Map(data.enrichedHoldings.map((e) => [e.symbol, e]));
            setHoldings((prev) =>
              prev.map((h) => {
                const e = bySymbol.get(h.symbol);
                if (!e) return h;
                const nextSector = h.sector ?? e.sector;
                const nextCountry = h.country ?? e.country;
                const nextCurrency = h.currency || e.currency || "USD";
                if (
                  nextSector === h.sector &&
                  nextCountry === h.country &&
                  nextCurrency === h.currency
                ) {
                  return h;
                }
                return {
                  ...h,
                  sector: nextSector,
                  country: nextCountry,
                  currency: nextCurrency,
                };
              }),
            );
          }
        }
      } catch {
        // Ignore aborted or offline
      } finally {
        setLoadingAnalytics(false);
      }
    }, 450);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [analyticsSignature]);

  // Fetch live quotes for any holding not yet in quotesBySymbol
  const symbolsKey = useMemo(
    () =>
      holdings
        .map((h) => h.symbol.toUpperCase())
        .sort()
        .join(","),
    [holdings],
  );

  useEffect(() => {
    const missing = holdings
      .map((h) => h.symbol.toUpperCase())
      .filter((s) => !quotesBySymbol[s]);
    if (missing.length === 0) return;

    const controller = new AbortController();
    fetch(`/api/prices/check?symbols=${encodeURIComponent(missing.join(","))}`, {
      signal: controller.signal,
    })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            quotes?: {
              symbol: string;
              quote: { price: number; dailyChange: number | null; currency: string } | null;
            }[];
          } | null,
        ) => {
          if (!data?.quotes?.length) return;
          setQuotesBySymbol((prev) => {
            const next = { ...prev };
            for (const entry of data.quotes!) {
              if (entry.quote) {
                next[entry.symbol.toUpperCase()] = {
                  price: entry.quote.price,
                  dailyChange: entry.quote.dailyChange,
                  currency: entry.quote.currency,
                };
              }
            }
            return next;
          });
        },
      )
      .catch(() => {});

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbolsKey]);

  function markDraftIfSubmitted() {
    setDirty(true);
    if (status === "submitted") {
      setStatus("draft");
    }
  }

  function handleAddInstrument(item: InstrumentSearchResult) {
    const symbol = item.symbol.toUpperCase();
    if (holdings.some((h) => h.symbol === symbol)) {
      toast.info(`${symbol} כבר נמצאת בתיק`);
      setSearchOpen(false);
      return;
    }
    if (holdings.length >= rules.maxStocks) {
      toast.error(`אפשר לבחור עד ${rules.maxStocks} מניות`);
      return;
    }

    const suggestedWeight = Math.min(
      rules.maxWeight,
      Math.max(1, Math.min(10, Math.round(Math.max(1, rules.totalWeight - totalWeight)))),
    );

    const newHolding: EditableHolding = {
      symbol,
      name: item.name,
      exchange: item.exchange || null,
      currency: item.currency || "USD",
      assetType: item.assetType as AssetType,
      sector: item.sector,
      country: item.country,
      weight: suggestedWeight,
    };

    if (typeof item.price === "number" && item.price > 0) {
      setQuotesBySymbol((prev) => ({
        ...prev,
        [symbol]: {
          price: item.price!,
          dailyChange: item.dailyChange ?? null,
          currency: item.currency || "USD",
        },
      }));
    }

    setHoldings((prev) => [...prev, newHolding]);
    markDraftIfSubmitted();
    setQuery("");
    setSearchOpen(false);

    // Enrich sector/country in background if missing
    if (!item.sector) {
      fetch(`/api/instruments/search?enrich=${encodeURIComponent(symbol)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data?.instrument) return;
          setHoldings((prev) =>
            prev.map((h) =>
              h.symbol === symbol
                ? {
                    ...h,
                    sector: h.sector ?? data.instrument.sector ?? null,
                    country: h.country ?? data.instrument.country ?? null,
                    currency: data.instrument.currency || h.currency,
                  }
                : h,
            ),
          );
        })
        .catch(() => {});
    }
  }

  function handleWeightChange(symbol: string, rawWeight: number) {
    const clamped = Math.max(0, Math.min(rules.maxWeight, Math.round(rawWeight * 100) / 100));
    setHoldings((prev) =>
      prev.map((h) => (h.symbol === symbol ? { ...h, weight: clamped } : h)),
    );
    markDraftIfSubmitted();
  }

  function handleRemove(symbol: string) {
    setHoldings((prev) => prev.filter((h) => h.symbol !== symbol));
    markDraftIfSubmitted();
  }

  function handleEqualSplit() {
    if (holdings.length === 0) return;
    const base = Math.floor((rules.totalWeight / holdings.length) * 100) / 100;
    const capped = Math.min(rules.maxWeight, base);
    const next = holdings.map((h) => ({ ...h, weight: capped }));

    // Put rounding remainder on first stock if under maxWeight
    const sum = next.reduce((a, h) => a + h.weight, 0);
    const diff = Math.round((rules.totalWeight - sum) * 100) / 100;
    if (diff > 0 && next[0].weight + diff <= rules.maxWeight) {
      next[0].weight = Math.round((next[0].weight + diff) * 100) / 100;
    }

    setHoldings(next);
    markDraftIfSubmitted();
  }

  function handleSave(mode: "draft" | "submitted") {
    startTransition(async () => {
      const res = await savePortfolioAction({
        mode,
        half,
        targetParticipantId: editingParticipant?.id,
        holdings,
      });

      if (!res.ok) {
        toast.error(res.error ?? "השמירה נכשלה");
        return;
      }

      const nextStatus = res.status ?? mode;
      setStatus(nextStatus);
      setDirty(false);

      if (!configured && !editingParticipant) {
        try {
          window.localStorage.setItem(
            DEMO_STORAGE_KEY,
            JSON.stringify({ holdings, status: nextStatus }),
          );
        } catch {
          // Ignore
        }
      }

      if (mode === "submitted") {
        toast.success("התיק הוגש בהצלחה! אפשר עדיין לערוך עד שעת הנעילה.");
      } else {
        toast.success("הטיוטה נשמרה");
      }
    });
  }

  const lockAt = useMemo(() => new Date(lockAtIso), [lockAtIso]);
  const countdownText = formatCountdown(new Date(), lockAt);
  const progressPct = Math.min(100, Math.max(0, (totalWeight / rules.totalWeight) * 100));
  const isOver100 = validation.remaining < -1e-9;
  const maxWeightExceeded = holdings.some((h) => h.weight > rules.maxWeight);
  const countValid = holdings.length >= 5 && holdings.length <= rules.maxStocks;

  const displaySectors = analytics?.sectors?.length ? analytics.sectors : instantAnalytics.sectors;
  const displayCountries = analytics?.countries?.length
    ? analytics.countries
    : instantAnalytics.countries;
  const displayCurrencies = analytics?.currencies?.length
    ? analytics.currencies
    : instantAnalytics.currencies;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              {editingParticipant
                ? `עריכת תיק: ${editingParticipant.name}`
                : `התיק שלי · H${half}`}
            </h1>
            {locked ? (
              <Badge variant="secondary" className="gap-1">
                <Lock className="size-3" />
                <span>נעול</span>
              </Badge>
            ) : status === "submitted" && !dirty ? (
              <Badge className="gap-1 bg-gain/15 text-gain hover:bg-gain/20">
                <CheckCircle2 className="size-3" />
                <span>הוגש</span>
              </Badge>
            ) : (
              <Badge variant="outline" className="gap-1">
                <FileEdit className="size-3" />
                <span>טיוטה</span>
              </Badge>
            )}
          </div>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock className="size-3.5" />
            <span>
              {countdownText} · נעילה ב-{formatDateTimeIL(lockAt)}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {showHalfSwitcher && (
            <div className="inline-flex rounded-lg border bg-muted/60 p-0.5 text-xs font-medium">
              {([1, 2] as const).map((hNum) => {
                const participantQuery = editingParticipant
                  ? `&participant=${encodeURIComponent(editingParticipant.id)}`
                  : "";
                return (
                  <Link
                    key={hNum}
                    href={`/portfolio?half=${hNum}${participantQuery}`}
                    className={cn(
                      "rounded-md px-2.5 py-1 transition-colors",
                      half === hNum
                        ? "bg-card text-primary shadow-2xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    H{hNum}
                  </Link>
                );
              })}
            </div>
          )}

          {!locked && half === 2 && h1HoldingsForCopy.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setHoldings(h1HoldingsForCopy);
                markDraftIfSubmitted();
                toast.success("המניות מ-H1 הועתקו לטיוטת H2");
              }}
              className="gap-1.5"
            >
              <Copy className="size-3.5" />
              <span>העתק מ-H1</span>
            </Button>
          )}

          {!locked && holdings.length >= 2 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleEqualSplit}
              className="gap-1.5"
            >
              <Scale className="size-3.5" />
              <span>חלוקה שווה</span>
            </Button>
          )}
        </div>
      </div>

      {half === 2 && !locked && (
        <div className="rounded-lg border bg-accent/50 px-3.5 py-2.5 text-xs text-accent-foreground">
          {h2Open
            ? "חלון השינויים לחצי השני פתוח. מי שלא מגיש שינוי ממשיך אוטומטית עם המניות והמשקלים מ-H1."
            : "תצוגת טיוטה לחצי השני (H2). ניתן להכין שינויים, ומי שלא משנה ממשיך עם תיק H1."}
        </div>
      )}

      {/* Stock search box */}
      {!locked && (
        <div ref={searchBoxRef} className="relative">
          <div className="relative">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSearchOpen(true);
              }}
              onFocus={() => setSearchOpen(true)}
              placeholder="חפש מניה (AAPL, טבע, NXSN, BTC-USD…)"
              className="h-11 bg-card ps-9 pe-9 text-sm shadow-xs"
              aria-label="חיפוש מניה להוספה לתיק"
            />
            {searching && (
              <Loader2 className="absolute end-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
            )}
          </div>

          {searchOpen && (
            <div className="absolute inset-x-0 top-full z-40 mt-1.5 max-h-72 overflow-y-auto rounded-xl border bg-popover p-1.5 shadow-md">
              {searchResults.length === 0 && !searching ? (
                <div className="px-3 py-4 text-center text-xs text-muted-foreground">
                  לא נמצאו תוצאות עבור &ldquo;{query}&rdquo;. נסו סימול באנגלית (למשל NVDA או TEVA.TA).
                </div>
              ) : (
                searchResults.map((item) => {
                  const alreadyAdded = holdings.some(
                    (h) => h.symbol === item.symbol.toUpperCase(),
                  );
                  return (
                    <button
                      key={item.symbol}
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() => handleAddInstrument(item)}
                      className="flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-start transition-colors hover:bg-muted disabled:opacity-50"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="ltr-num font-semibold text-sm">{item.symbol}</span>
                          <Badge variant="secondary" className="ltr-num text-[10px] px-1.5 py-0">
                            {item.exchange || item.assetType}
                          </Badge>
                          <Badge variant="outline" className="ltr-num text-[10px] px-1.5 py-0">
                            {item.currency === "ILA" ? "אג' (₪)" : item.currency}
                          </Badge>
                        </div>
                        <div dir="auto" className="truncate text-xs text-muted-foreground text-start">
                          {item.name}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2.5">
                        {typeof item.price === "number" && item.price > 0 && (
                          <div className="text-end">
                            <div className="ltr-num text-xs font-semibold text-foreground">
                              {formatPrice(item.price, item.currency)}
                            </div>
                            {item.dailyChange !== null && item.dailyChange !== undefined && (
                              <ReturnBadge value={item.dailyChange} size="sm" showArrow={true} />
                            )}
                          </div>
                        )}
                        {alreadyAdded ? (
                          <Check className="size-4 shrink-0 text-gain" />
                        ) : (
                          <Plus className="size-4 shrink-0 text-primary" />
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* Holdings list */}
      <Card className="border shadow-xs">
        <CardContent className="divide-y p-0">
          {holdings.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
              <p className="text-sm font-medium">התיק עדיין ריק</p>
              <p className="max-w-xs text-xs text-muted-foreground">
                חפשו למעלה לפחות 5 מניות (עד 10), חלקו ביניהן 100% עם מקסימום 20% למניה, והגישו לפני הנעילה.
              </p>
            </div>
          ) : (
            holdings.map((h) => {
              const liveQuote = quotesBySymbol[h.symbol.toUpperCase()];
              return (
              <div key={h.symbol} className="space-y-3 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="ltr-num text-sm font-semibold">{h.symbol}</span>
                      <span dir="auto" className="truncate text-xs text-muted-foreground max-w-[170px] sm:max-w-[260px]">
                        {h.name}
                      </span>
                      {liveQuote && (
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-muted/60 px-2 py-0.5 text-xs">
                          <span className="ltr-num font-semibold text-foreground">
                            {formatPrice(liveQuote.price, liveQuote.currency || h.currency)}
                          </span>
                          {liveQuote.dailyChange !== null && (
                            <ReturnBadge value={liveQuote.dailyChange} size="sm" showArrow={true} />
                          )}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span>{translateSector(h.sector)}</span>
                      <span>·</span>
                      <span>{translateCountry(h.country, h.symbol)}</span>
                      <span>·</span>
                      <span className="ltr-num">
                        {h.currency === "ILA" ? "₪ (אג')" : h.currency}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {locked ? (
                      <div className="flex items-center gap-3">
                        <span className="ltr-num text-xs text-muted-foreground">{h.weight}%</span>
                        {h.stockReturn !== undefined && (
                          <ReturnBadge value={h.stockReturn} size="sm" showArrow={false} />
                        )}
                      </div>
                    ) : (
                      <>
                        <div className="relative w-20" dir="ltr">
                          <Input
                            type="number"
                            min={0}
                            max={rules.maxWeight}
                            step={0.5}
                            value={h.weight}
                            onChange={(e) => {
                              const parsed = parseFloat(e.target.value);
                              handleWeightChange(h.symbol, Number.isNaN(parsed) ? 0 : parsed);
                            }}
                            aria-label={`משקל עבור ${h.symbol}`}
                            className="ltr-num h-8 pr-6 pl-2 text-center text-sm font-semibold"
                          />
                          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                            %
                          </span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => handleRemove(h.symbol)}
                          aria-label={`הסר את ${h.symbol}`}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <X className="size-4" />
                        </Button>
                      </>
                    )}
                  </div>
                </div>

                {!locked && (
                  <div className="pt-0.5">
                    <Slider
                      value={[h.weight]}
                      min={0}
                      max={rules.maxWeight}
                      step={1}
                      onValueChange={(val) => {
                        const nextVal = Array.isArray(val) ? val[0] : val;
                        if (typeof nextVal === "number") {
                          handleWeightChange(h.symbol, nextVal);
                        }
                      }}
                    />
                  </div>
                )}
              </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Live Rules Progress & Validation Bar */}
      <Card className="border shadow-xs">
        <CardContent className="space-y-3 p-4">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium">סכום משקלות</span>
            <span
              className={`ltr-num font-semibold ${
                Math.abs(validation.remaining) < 1e-9
                  ? "text-gain"
                  : isOver100
                    ? "text-loss"
                    : "text-foreground"
              }`}
            >
              {totalWeight}% / {rules.totalWeight}%
            </span>
          </div>

          <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full rounded-full transition-all duration-200 ${
                Math.abs(validation.remaining) < 1e-9
                  ? "bg-gain"
                  : isOver100
                    ? "bg-loss"
                    : "bg-primary"
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Remaining status message */}
          <div className="flex items-center gap-1.5 text-xs font-medium">
            {validation.ok ? (
              <>
                <CheckCircle2 className="size-4 shrink-0 text-gain" />
                <span className="text-gain">התיק עומד בכל החוקים ומוכן להגשה</span>
              </>
            ) : (
              <>
                <AlertCircle className="size-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="text-amber-700 dark:text-amber-300">
                  {validation.remaining > 0
                    ? `חסרים ${validation.remaining}% ל-${rules.totalWeight}%`
                    : validation.remaining < 0
                      ? `עברתם את ${rules.totalWeight}% ב-${Math.abs(validation.remaining)}%`
                      : validation.errors[0]?.message}
                </span>
              </>
            )}
          </div>

          {/* Compact checklist */}
          <div className="flex flex-wrap gap-x-4 gap-y-1.5 border-t pt-2.5 text-xs text-muted-foreground">
            <span className={`inline-flex items-center gap-1 ${countValid ? "text-gain" : ""}`}>
              {countValid ? (
                <Check className="size-3.5" />
              ) : (
                <AlertCircle className="size-3.5 text-muted-foreground" />
              )}
              <span className="ltr-num">
                {holdings.length}/{rules.maxStocks}
              </span>
              <span>מניות (מינימום 5)</span>
            </span>
            <span
              className={`inline-flex items-center gap-1 ${!maxWeightExceeded && holdings.length > 0 ? "text-gain" : ""}`}
            >
              {!maxWeightExceeded ? (
                <Check className="size-3.5" />
              ) : (
                <AlertCircle className="size-3.5 text-loss" />
              )}
              <span>אף מניה מעל {rules.maxWeight}%</span>
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Quick Live Analytics Card (PRD §6.2 & DESIGN §5.2) */}
      {holdings.length > 0 && (
        <Card className="border shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base">
                <BarChart3 className="size-4 text-primary" />
                <span>ניתוח מהיר (מתעדכן תוך כדי)</span>
              </CardTitle>
              {loadingAnalytics && (
                <Loader2 className="size-4 animate-spin text-muted-foreground" />
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Key risk metrics */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-lg border bg-muted/30 p-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>בטא (מול SPY)</span>
                  <MetricInfoDialog
                    title="בטא (מול SPY)"
                    formula="β = Cov(R_stock, R_SPY) / Var(R_SPY)"
                    explanation="מודדת עד כמה התיק רגיש לתנודות של מדד S&P 500 לפי היסטוריית השנה האחרונה. בטא מעל 1 אומרת שהתיק נוטה לזוז חזק יותר מהשוק."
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
                    <span className="ltr-num font-medium">{analytics.betaTa125.toFixed(2)}</span>
                  </div>
                )}
              </div>

              <div className="rounded-lg border bg-muted/30 p-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>תנודתיות צפויה</span>
                  <MetricInfoDialog
                    title="תנודתיות שנתית צפויה"
                    formula="σ_annual = StdDev(R_daily) × √252"
                    explanation="סטיית התקן היומית של התיק לפי השנה האחרונה, מתורגמת למונחים שנתיים. מדד זה משמש גם כשובר שוויון בסוף השנה (תנודתיות נמוכה יותר מנצחת)."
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
                    title="מספר מניות אפקטיבי (ריכוזיות)"
                    formula="N_eff = 1 / Σ (w_i)²"
                    explanation="מודד עד כמה התיק מפוזר בפועל. בתיק של 5 מניות עם 20% כל אחת המספר הוא 5.0. ככל שהמשקלים פחות אחידים, המספר יורד."
                  />
                </div>
                <div className="ltr-num mt-1 text-lg font-semibold">
                  {instantAnalytics.effectiveStockCount.toFixed(1)}
                </div>
              </div>
            </div>

            {/* Sectors donut + legend */}
            {displaySectors.length > 0 && (
              <div className="grid items-center gap-4 border-t pt-4 sm:grid-cols-[150px_1fr]">
                <div className="mx-auto h-36 w-36" dir="ltr">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={displaySectors}
                        dataKey="weight"
                        nameKey="label"
                        innerRadius={36}
                        outerRadius={60}
                        paddingAngle={2}
                      >
                        {displaySectors.map((entry, idx) => (
                          <Cell
                            key={entry.label}
                            fill={CHART_COLORS[idx % CHART_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value) => [`${Number(value).toFixed(1)}%`, "משקל"]}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="max-w-md space-y-2">
                  <div className="text-xs font-medium text-muted-foreground">חלוקת סקטורים</div>
                  <div className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
                    {displaySectors.map((s, idx) => (
                      <div key={s.label} className="flex items-center justify-between gap-3 text-xs">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="size-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                          />
                          <span className="truncate">{s.label}</span>
                        </div>
                        <span className="ltr-num font-medium">{s.weight.toFixed(0)}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Countries & currencies split */}
            <div className="grid gap-3 border-t pt-3 text-xs sm:grid-cols-2">
              <div className="space-y-1.5">
                <div className="font-medium text-muted-foreground">חשיפה למדינות</div>
                <div className="flex flex-wrap gap-2">
                  {displayCountries.map((c) => (
                    <Badge key={c.label} variant="secondary" className="gap-1 font-normal">
                      <span>{c.label}</span>
                      <span className="ltr-num font-semibold">{c.weight.toFixed(0)}%</span>
                    </Badge>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="font-medium text-muted-foreground">חשיפה למטבעות</div>
                <div className="flex flex-wrap gap-2">
                  {displayCurrencies.map((c) => (
                    <Badge key={c.label} variant="secondary" className="gap-1 font-normal">
                      <span>{c.label}</span>
                      <span className="ltr-num font-semibold">{c.weight.toFixed(0)}%</span>
                    </Badge>
                  ))}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Action buttons (Draft & Submit) */}
      {!locked && (
        <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-11 flex-1 gap-2"
            disabled={isPending || holdings.length === 0}
            onClick={() => handleSave("draft")}
          >
            {isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            <span>שמור טיוטה</span>
          </Button>
          <Button
            type="button"
            size="lg"
            className="h-11 flex-1 gap-2"
            disabled={isPending || !validation.ok}
            onClick={() => handleSave("submitted")}
          >
            {isPending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            <span>{status === "submitted" && !dirty ? "התיק הוגש" : "הגש תיק"}</span>
          </Button>
        </div>
      )}
    </div>
  );
}
