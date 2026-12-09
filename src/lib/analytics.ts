export interface DatePrice {
  date: string; // YYYY-MM-DD
  price: number; // adjClose
}

export interface PortfolioExposureItem {
  label: string;
  weight: number; // percent (0-100)
}

export interface ExpectedPortfolioAnalytics {
  betaSpy: number | null;
  betaTa125: number | null;
  annualizedVolatility: number | null; // fraction, e.g. 0.25 = 25%
  effectiveStockCount: number;
  sectors: PortfolioExposureItem[];
  countries: PortfolioExposureItem[];
  currencies: PortfolioExposureItem[];
  dataPoints: number;
}

export interface HoldingMetadataInput {
  symbol: string;
  weight: number; // percent (e.g. 20 = 20%)
  sector?: string | null;
  country?: string | null;
  currency?: string | null;
}

const TRADING_DAYS_PER_YEAR = 252;

/**
 * Computes simple period-over-period returns from an ordered price series.
 * Returns a map from date -> simple return fraction.
 */
export function simpleReturnSeries(points: DatePrice[]): Map<string, number> {
  const sorted = [...points]
    .filter((p) => Number.isFinite(p.price) && p.price > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  const returns = new Map<string, number>();
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1].price;
    const curr = sorted[i].price;
    if (prev > 0) {
      returns.set(sorted[i].date, curr / prev - 1);
    }
  }
  return returns;
}

/**
 * Aligns two return maps strictly on dates where both series have observations (PRD §7).
 */
export function alignReturnMaps(
  assetReturns: Map<string, number>,
  benchmarkReturns: Map<string, number>,
): { dates: string[]; asset: number[]; benchmark: number[] } {
  const dates: string[] = [];
  const asset: number[] = [];
  const benchmark: number[] = [];

  for (const [date, rAsset] of assetReturns.entries()) {
    const rBench = benchmarkReturns.get(date);
    if (rBench !== undefined && Number.isFinite(rAsset) && Number.isFinite(rBench)) {
      dates.push(date);
      asset.push(rAsset);
      benchmark.push(rBench);
    }
  }

  return { dates, asset, benchmark };
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

/**
 * Sample variance (ddof = 1).
 */
export function sampleVariance(values: number[]): number | null {
  if (values.length < 2) return null;
  const m = mean(values);
  let sumSq = 0;
  for (const v of values) {
    const d = v - m;
    sumSq += d * d;
  }
  return sumSq / (values.length - 1);
}

/**
 * Sample covariance (ddof = 1).
 */
export function sampleCovariance(xs: number[], ys: number[]): number | null {
  if (xs.length !== ys.length || xs.length < 2) return null;
  const mx = mean(xs);
  const my = mean(ys);
  let sum = 0;
  for (let i = 0; i < xs.length; i++) {
    sum += (xs[i] - mx) * (ys[i] - my);
  }
  return sum / (xs.length - 1);
}

/**
 * Annualized volatility = sample daily standard deviation * sqrt(252) (PRD §7).
 */
export function annualizedVolatility(dailyReturns: number[]): number | null {
  const variance = sampleVariance(dailyReturns);
  if (variance === null) return null;
  return Math.sqrt(variance) * Math.sqrt(TRADING_DAYS_PER_YEAR);
}

/**
 * Beta = cov(asset, benchmark) / var(benchmark) (PRD §7).
 */
export function calculateBeta(
  assetReturns: number[],
  benchmarkReturns: number[],
): number | null {
  const varBench = sampleVariance(benchmarkReturns);
  if (varBench === null || varBench <= 1e-16) return null;
  const cov = sampleCovariance(assetReturns, benchmarkReturns);
  if (cov === null) return null;
  return cov / varBench;
}

/**
 * Effective number of stocks (concentration): 1 / sum((w_i / totalWeight)^2) (PRD §7).
 * Weights are passed in percent (e.g. [20, 20, 20, 20, 20] -> 5.0).
 */
export function effectiveStockCount(weights: number[]): number {
  const positive = weights.filter((w) => Number.isFinite(w) && w > 0);
  const total = positive.reduce((a, b) => a + b, 0);
  if (total <= 0) return 0;

  let hhi = 0;
  for (const w of positive) {
    const frac = w / total;
    hhi += frac * frac;
  }
  return hhi > 0 ? 1 / hhi : 0;
}

/**
 * Aggregates holdings into normalized exposure buckets (summing to 100% of current weights).
 */
export function exposureBreakdown(
  items: { weight: number; label: string }[],
): PortfolioExposureItem[] {
  const total = items.reduce((a, i) => a + (i.weight > 0 ? i.weight : 0), 0);
  if (total <= 0) return [];

  const buckets = new Map<string, number>();
  for (const item of items) {
    if (!(item.weight > 0)) continue;
    const key = item.label.trim() || "אחר";
    buckets.set(key, (buckets.get(key) ?? 0) + item.weight);
  }

  return [...buckets.entries()]
    .map(([label, weight]) => ({
      label,
      weight: Math.round((weight / total) * 10000) / 100,
    }))
    .sort((a, b) => b.weight - a.weight);
}

const SECTOR_HEBREW: Record<string, string> = {
  Technology: "טכנולוגיה",
  "Financial Services": "פיננסים",
  Healthcare: "בריאות",
  "Consumer Cyclical": "צריכה מחזורית",
  "Consumer Defensive": "צריכה בסיסית",
  Energy: "אנרגיה",
  Industrials: "תעשייה",
  "Communication Services": "תקשורת",
  "Basic Materials": "חומרי גלם",
  "Real Estate": "נדל\"ן",
  Utilities: "תשתיות",
  ETF: "תעודות סל",
  Crypto: "קריפטו",
  "Broad Market": "מדד רחב",
};

export function translateSector(sector?: string | null): string {
  if (!sector) return "אחר";
  return SECTOR_HEBREW[sector] ?? sector;
}

export function translateCountry(country?: string | null, symbol?: string): string {
  const c = country?.toUpperCase();
  if (c === "IL" || c === "ISRAEL" || symbol?.toUpperCase().endsWith(".TA")) {
    return "ישראל";
  }
  if (c === "US" || c === "USA" || c === "UNITED STATES") {
    return "ארה\"ב";
  }
  if (c === "GLOBAL" || symbol?.toUpperCase().endsWith("-USD")) {
    return "גלובלי";
  }
  return country || "אחר";
}

export function normalizeCurrencyLabel(currency?: string | null, symbol?: string): string {
  const cur = currency?.toUpperCase();
  if (cur === "ILS" || cur === "ILA" || symbol?.toUpperCase().endsWith(".TA")) {
    return "₪ שקל";
  }
  if (cur === "USD") {
    return "$ דולר";
  }
  return cur || "$ דולר";
}

/**
 * Computes expected portfolio analytics from historical price series (1-year lookback, PRD §7).
 * - Portfolio beta = weighted average of per-stock betas (aligned per stock against benchmark).
 * - Portfolio volatility = annualized std dev of weighted portfolio daily returns on common dates.
 */
export function computeExpectedPortfolioAnalytics(
  holdings: HoldingMetadataInput[],
  priceHistories: Record<string, DatePrice[]>,
  spyHistory: DatePrice[],
  ta125History?: DatePrice[],
): ExpectedPortfolioAnalytics {
  const validHoldings = holdings.filter((h) => h.weight > 0);
  const totalWeight = validHoldings.reduce((a, h) => a + h.weight, 0);

  const sectors = exposureBreakdown(
    validHoldings.map((h) => ({
      weight: h.weight,
      label: translateSector(h.sector),
    })),
  );
  const countries = exposureBreakdown(
    validHoldings.map((h) => ({
      weight: h.weight,
      label: translateCountry(h.country, h.symbol),
    })),
  );
  const currencies = exposureBreakdown(
    validHoldings.map((h) => ({
      weight: h.weight,
      label: normalizeCurrencyLabel(h.currency, h.symbol),
    })),
  );

  const effCount = effectiveStockCount(validHoldings.map((h) => h.weight));

  if (validHoldings.length === 0 || totalWeight <= 0) {
    return {
      betaSpy: null,
      betaTa125: null,
      annualizedVolatility: null,
      effectiveStockCount: 0,
      sectors,
      countries,
      currencies,
      dataPoints: 0,
    };
  }

  const spyReturns = simpleReturnSeries(spyHistory);
  const taReturns = ta125History ? simpleReturnSeries(ta125History) : new Map<string, number>();

  const holdingReturnMaps = new Map<string, Map<string, number>>();
  for (const h of validHoldings) {
    const pts = priceHistories[h.symbol] ?? [];
    holdingReturnMaps.set(h.symbol, simpleReturnSeries(pts));
  }

  // Weighted average beta vs SPY
  let spyBetaWeightedSum = 0;
  let spyBetaWeightCovered = 0;
  for (const h of validHoldings) {
    const rMap = holdingReturnMaps.get(h.symbol);
    if (!rMap || spyReturns.size < 2) continue;
    const aligned = alignReturnMaps(rMap, spyReturns);
    const beta = calculateBeta(aligned.asset, aligned.benchmark);
    if (beta !== null) {
      spyBetaWeightedSum += (h.weight / totalWeight) * beta;
      spyBetaWeightCovered += h.weight / totalWeight;
    }
  }
  const betaSpy =
    spyBetaWeightCovered > 0.01 ? spyBetaWeightedSum / spyBetaWeightCovered : null;

  // Weighted average beta vs TA-125 (only when portfolio contains TASE holdings)
  const hasTase = validHoldings.some((h) => h.symbol.toUpperCase().endsWith(".TA"));
  let betaTa125: number | null = null;
  if (hasTase && taReturns.size >= 2) {
    let taBetaWeightedSum = 0;
    let taBetaWeightCovered = 0;
    for (const h of validHoldings) {
      const rMap = holdingReturnMaps.get(h.symbol);
      if (!rMap) continue;
      const aligned = alignReturnMaps(rMap, taReturns);
      const beta = calculateBeta(aligned.asset, aligned.benchmark);
      if (beta !== null) {
        taBetaWeightedSum += (h.weight / totalWeight) * beta;
        taBetaWeightCovered += h.weight / totalWeight;
      }
    }
    betaTa125 = taBetaWeightCovered > 0.01 ? taBetaWeightedSum / taBetaWeightCovered : null;
  }

  // Portfolio daily return series on dates where holdings have observations
  // Collect all dates appearing in at least one holding, and compute weighted return
  // across holdings available on that date (renormalizing if a different market calendar holiday occurs).
  const allDates = new Set<string>();
  for (const rMap of holdingReturnMaps.values()) {
    for (const d of rMap.keys()) {
      allDates.add(d);
    }
  }

  const portfolioDailyReturns: number[] = [];
  const sortedDates = [...allDates].sort();
  for (const date of sortedDates) {
    let dayReturn = 0;
    let coveredWeight = 0;
    for (const h of validHoldings) {
      const r = holdingReturnMaps.get(h.symbol)?.get(date);
      if (r !== undefined) {
        dayReturn += h.weight * r;
        coveredWeight += h.weight;
      }
    }
    // Require at least 50% of portfolio weight trading on that date
    if (coveredWeight >= totalWeight * 0.5) {
      portfolioDailyReturns.push(dayReturn / coveredWeight);
    }
  }

  const vol = annualizedVolatility(portfolioDailyReturns);

  return {
    betaSpy,
    betaTa125,
    annualizedVolatility: vol,
    effectiveStockCount: effCount,
    sectors,
    countries,
    currencies,
    dataPoints: portfolioDailyReturns.length,
  };
}
