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

export interface RiskContributionItem {
  symbol: string;
  weight: number; // percent (0-100)
  riskShare: number; // percent of total portfolio variance (0-100)
  standaloneVolatility: number | null;
}

export interface FactorLoading {
  key: FactorKey;
  label: string;
  formulaLabel: string;
  beta: number;
}

export interface FactorRegressionResult {
  loadings: FactorLoading[];
  alphaAnnualized: number; // fraction
  rSquared: number; // 0..1
  observations: number;
  lowR2Warning: boolean;
}

export interface FullPortfolioAnalytics extends ExpectedPortfolioAnalytics {
  mode: "expected" | "realized";
  spyVolatility: number | null;
  maxDrawdown: number | null; // negative fraction, e.g. -0.18 = -18%
  sharpeRatio: number | null;
  riskFreeRate: number; // annual fraction, e.g. 0.045
  annualizedReturn: number | null;
  riskContributions: RiskContributionItem[];
  factors: FactorRegressionResult | null;
}

export interface HoldingMetadataInput {
  symbol: string;
  weight: number; // percent (e.g. 20 = 20%)
  sector?: string | null;
  country?: string | null;
  currency?: string | null;
}

export type FactorKey = "market" | "size" | "value" | "momentum" | "quality" | "lowVol";

export const FACTOR_DEFINITIONS: {
  key: FactorKey;
  label: string;
  formulaLabel: string;
  longSymbol: string;
  shortSymbol: string | null;
}[] = [
  { key: "market", label: "שוק", formulaLabel: "SPY", longSymbol: "SPY", shortSymbol: null },
  { key: "size", label: "גודל", formulaLabel: "IWM − SPY", longSymbol: "IWM", shortSymbol: "SPY" },
  { key: "value", label: "ערך", formulaLabel: "IVE − IVW", longSymbol: "IVE", shortSymbol: "IVW" },
  { key: "momentum", label: "מומנטום", formulaLabel: "MTUM − SPY", longSymbol: "MTUM", shortSymbol: "SPY" },
  { key: "quality", label: "איכות", formulaLabel: "QUAL − SPY", longSymbol: "QUAL", shortSymbol: "SPY" },
  { key: "lowVol", label: "תנודתיות נמוכה", formulaLabel: "USMV − SPY", longSymbol: "USMV", shortSymbol: "SPY" },
];

export const FACTOR_ETFS = ["SPY", "IWM", "IVE", "IVW", "MTUM", "QUAL", "USMV"] as const;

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
 * Pearson correlation coefficient in [-1, 1].
 */
export function pearsonCorrelation(xs: number[], ys: number[]): number | null {
  if (xs.length !== ys.length || xs.length < 2) return null;
  const vx = sampleVariance(xs);
  const vy = sampleVariance(ys);
  if (vx === null || vy === null || vx <= 1e-16 || vy <= 1e-16) return null;
  const cov = sampleCovariance(xs, ys);
  if (cov === null) return null;
  return Math.max(-1, Math.min(1, cov / Math.sqrt(vx * vy)));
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
 * Annualized geometric return from a series of daily simple returns.
 */
export function annualizedReturn(dailyReturns: number[]): number | null {
  if (dailyReturns.length < 2) return null;
  let wealth = 1;
  for (const r of dailyReturns) {
    wealth *= 1 + r;
    if (wealth <= 0) return -1;
  }
  return Math.pow(wealth, TRADING_DAYS_PER_YEAR / dailyReturns.length) - 1;
}

/**
 * Maximum peak-to-trough drawdown on a daily return series (returns negative fraction, e.g. -0.15).
 */
export function maxDrawdown(dailyReturns: number[]): number | null {
  if (dailyReturns.length === 0) return null;
  let wealth = 1;
  let peak = 1;
  let worst = 0;

  for (const r of dailyReturns) {
    wealth *= 1 + r;
    if (wealth > peak) {
      peak = wealth;
    } else if (peak > 0) {
      const dd = wealth / peak - 1;
      if (dd < worst) worst = dd;
    }
  }
  return worst;
}

/**
 * Sharpe Ratio = (annualizedReturn - riskFreeRate) / annualizedVolatility (PRD §7).
 */
export function sharpeRatio(
  dailyReturns: number[],
  annualRiskFreeRate: number,
): number | null {
  const annRet = annualizedReturn(dailyReturns);
  const annVol = annualizedVolatility(dailyReturns);
  if (annRet === null || annVol === null || annVol <= 1e-12) return null;
  return (annRet - annualRiskFreeRate) / annVol;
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
 * Computes Euler percentage risk contribution per holding using the sample covariance matrix:
 * riskShare_i = w_i * (Σ w)_i / (w^T Σ w) * 100. Sums to 100%.
 */
export function computeRiskContributions(
  holdings: { symbol: string; weight: number }[],
  holdingReturnMaps: Map<string, Map<string, number>>,
): RiskContributionItem[] {
  const valid = holdings.filter((h) => h.weight > 0);
  const totalWeight = valid.reduce((a, h) => a + h.weight, 0);
  if (valid.length === 0 || totalWeight <= 0) return [];

  const n = valid.length;
  const weights = valid.map((h) => h.weight / totalWeight);

  // Pairwise sample covariance on common trading dates for each (i, j) pair
  const covMatrix: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const standaloneVols: (number | null)[] = Array(n).fill(null);

  for (let i = 0; i < n; i++) {
    const mapI = holdingReturnMaps.get(valid[i].symbol);
    if (!mapI || mapI.size < 2) continue;
    const valsI = [...mapI.values()];
    const varI = sampleVariance(valsI);
    if (varI !== null) {
      covMatrix[i][i] = varI;
      standaloneVols[i] = Math.sqrt(varI) * Math.sqrt(TRADING_DAYS_PER_YEAR);
    }

    for (let j = i + 1; j < n; j++) {
      const mapJ = holdingReturnMaps.get(valid[j].symbol);
      if (!mapJ || mapJ.size < 2) continue;
      const aligned = alignReturnMaps(mapI, mapJ);
      const c = sampleCovariance(aligned.asset, aligned.benchmark);
      if (c !== null) {
        covMatrix[i][j] = c;
        covMatrix[j][i] = c;
      }
    }
  }

  // Compute Σw and w^T Σ w
  const sigmaW = Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < n; j++) {
      s += covMatrix[i][j] * weights[j];
    }
    sigmaW[i] = s;
  }

  let portVar = 0;
  for (let i = 0; i < n; i++) {
    portVar += weights[i] * sigmaW[i];
  }

  if (portVar <= 1e-16) {
    return valid
      .map((h, i) => ({
        symbol: h.symbol,
        weight: Math.round((h.weight / totalWeight) * 10000) / 100,
        riskShare: Math.round((h.weight / totalWeight) * 10000) / 100,
        standaloneVolatility: standaloneVols[i],
      }))
      .sort((a, b) => b.riskShare - a.riskShare);
  }

  return valid
    .map((h, i) => ({
      symbol: h.symbol,
      weight: Math.round((h.weight / totalWeight) * 10000) / 100,
      riskShare: Math.round(((weights[i] * sigmaW[i]) / portVar) * 10000) / 100,
      standaloneVolatility: standaloneVols[i],
    }))
    .sort((a, b) => b.riskShare - a.riskShare);
}

/**
 * Solves linear system A x = b using Gaussian elimination with partial pivoting.
 */
function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let row = col + 1; row < n; row++) {
      const val = Math.abs(M[row][col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = row;
      }
    }
    if (maxVal < 1e-14) return null;

    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let j = col; j <= n; j++) {
      M[col][j] /= pivot;
    }

    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      if (factor === 0) continue;
      for (let j = col; j <= n; j++) {
        M[row][j] -= factor * M[col][j];
      }
    }
  }

  return M.map((row) => row[n]);
}

/**
 * Builds daily return maps for the 6 ETF factors defined in PRD §7.
 */
export function buildFactorReturnSeries(
  etfHistories: Record<string, DatePrice[]>,
): Record<FactorKey, Map<string, number>> {
  const returnsByEtf: Record<string, Map<string, number>> = {};
  for (const sym of FACTOR_ETFS) {
    returnsByEtf[sym] = simpleReturnSeries(etfHistories[sym] ?? []);
  }

  const out = {} as Record<FactorKey, Map<string, number>>;
  for (const def of FACTOR_DEFINITIONS) {
    const longMap = returnsByEtf[def.longSymbol] ?? new Map<string, number>();
    if (!def.shortSymbol) {
      out[def.key] = longMap;
    } else {
      const shortMap = returnsByEtf[def.shortSymbol] ?? new Map<string, number>();
      const spread = new Map<string, number>();
      for (const [date, rLong] of longMap.entries()) {
        const rShort = shortMap.get(date);
        if (rShort !== undefined) {
          spread.set(date, rLong - rShort);
        }
      }
      out[def.key] = spread;
    }
  }
  return out;
}

/**
 * Multiple OLS regression of portfolio daily returns on the 6 ETF factors (PRD §7).
 * Returns factor loadings, annualized alpha, R^2, observation count, and low-R^2 warning (< 0.30).
 */
export function runFactorRegression(
  portfolioReturns: Map<string, number>,
  factorSeries: Record<FactorKey, Map<string, number>>,
): FactorRegressionResult | null {
  const activeDefs = FACTOR_DEFINITIONS.filter(
    (def) => (factorSeries[def.key]?.size ?? 0) >= 15,
  );
  if (activeDefs.length === 0) return null;

  // Align on dates present in portfolio AND all active factors
  const dates: string[] = [];
  for (const date of portfolioReturns.keys()) {
    if (activeDefs.every((def) => factorSeries[def.key].has(date))) {
      dates.push(date);
    }
  }
  dates.sort();

  const k = activeDefs.length;
  if (dates.length < k + 5) return null;

  const p = k + 1; // intercept + k factors
  const XtX: number[][] = Array.from({ length: p }, () => Array(p).fill(0));
  const Xty: number[] = Array(p).fill(0);
  const ys: number[] = [];
  const xsRows: number[][] = [];

  for (const date of dates) {
    const y = portfolioReturns.get(date)!;
    const xRow = [1, ...activeDefs.map((def) => factorSeries[def.key].get(date)!)];
    ys.push(y);
    xsRows.push(xRow);

    for (let i = 0; i < p; i++) {
      Xty[i] += xRow[i] * y;
      for (let j = 0; j < p; j++) {
        XtX[i][j] += xRow[i] * xRow[j];
      }
    }
  }

  // Tiny ridge stabilization only on non-intercept diagonal if near-singular
  let coef = solveLinearSystem(XtX, Xty);
  if (!coef) {
    const reg = XtX.map((row, i) =>
      row.map((val, j) => (i === j && i > 0 ? val + 1e-10 : val)),
    );
    coef = solveLinearSystem(reg, Xty);
  }
  if (!coef) return null;

  const yMean = mean(ys);
  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < ys.length; i++) {
    let pred = 0;
    for (let j = 0; j < p; j++) pred += coef[j] * xsRows[i][j];
    const diff = ys[i] - yMean;
    const err = ys[i] - pred;
    ssTot += diff * diff;
    ssRes += err * err;
  }

  const rSquared = ssTot > 1e-16 ? Math.max(0, Math.min(1, 1 - ssRes / ssTot)) : 0;
  const alphaAnnualized = coef[0] * TRADING_DAYS_PER_YEAR;

  const loadings: FactorLoading[] = activeDefs.map((def, idx) => ({
    key: def.key,
    label: def.label,
    formulaLabel: def.formulaLabel,
    beta: coef[idx + 1],
  }));

  return {
    loadings,
    alphaAnnualized,
    rSquared,
    observations: dates.length,
    lowR2Warning: rSquared < 0.3,
  };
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
 * Builds weighted portfolio daily return map from holding histories.
 */
export function buildPortfolioDailyReturnMap(
  holdings: { symbol: string; weight: number }[],
  holdingReturnMaps: Map<string, Map<string, number>>,
): Map<string, number> {
  const valid = holdings.filter((h) => h.weight > 0);
  const totalWeight = valid.reduce((a, h) => a + h.weight, 0);
  const out = new Map<string, number>();
  if (valid.length === 0 || totalWeight <= 0) return out;

  const allDates = new Set<string>();
  for (const rMap of holdingReturnMaps.values()) {
    for (const d of rMap.keys()) allDates.add(d);
  }

  for (const date of [...allDates].sort()) {
    let dayReturn = 0;
    let coveredWeight = 0;
    for (const h of valid) {
      const r = holdingReturnMaps.get(h.symbol)?.get(date);
      if (r !== undefined) {
        dayReturn += h.weight * r;
        coveredWeight += h.weight;
      }
    }
    if (coveredWeight >= totalWeight * 0.5) {
      out.set(date, dayReturn / coveredWeight);
    }
  }
  return out;
}

/**
 * Computes expected portfolio analytics from historical price series (1-year lookback, PRD §7).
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

  const portfolioMap = buildPortfolioDailyReturnMap(validHoldings, holdingReturnMaps);
  const portfolioDailyReturns = [...portfolioMap.values()];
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

/**
 * Full Stage 3 analytics: beta, volatility vs SPY, max drawdown, Sharpe (^IRX),
 * Euler risk contributions, 6-factor OLS regression (with R^2 & alpha), and exposures.
 */
export function computeFullPortfolioAnalytics(input: {
  mode: "expected" | "realized";
  holdings: HoldingMetadataInput[];
  priceHistories: Record<string, DatePrice[]>;
  etfHistories: Record<string, DatePrice[]>;
  ta125History?: DatePrice[];
  /** Optional explicit daily returns map for realized mode (from daily_snapshots) */
  realizedPortfolioReturns?: Map<string, number>;
  /** Annual risk-free rate as fraction (e.g. ^IRX / 100 = 0.043). Defaults to 0.043. */
  riskFreeRate?: number;
}): FullPortfolioAnalytics {
  const rf = input.riskFreeRate ?? 0.043;
  const spyHistory = input.etfHistories["SPY"] ?? input.priceHistories["SPY"] ?? [];
  const base = computeExpectedPortfolioAnalytics(
    input.holdings,
    input.priceHistories,
    spyHistory,
    input.ta125History,
  );

  const validHoldings = input.holdings.filter((h) => h.weight > 0);
  const holdingReturnMaps = new Map<string, Map<string, number>>();
  for (const h of validHoldings) {
    holdingReturnMaps.set(h.symbol, simpleReturnSeries(input.priceHistories[h.symbol] ?? []));
  }

  const portfolioMap =
    input.mode === "realized" && input.realizedPortfolioReturns
      ? input.realizedPortfolioReturns
      : buildPortfolioDailyReturnMap(validHoldings, holdingReturnMaps);

  const dailyList = [...portfolioMap.values()];
  const spyReturnMap = simpleReturnSeries(spyHistory);
  const spyAligned = alignReturnMaps(portfolioMap, spyReturnMap);

  const vol = annualizedVolatility(dailyList);
  const spyVol = annualizedVolatility(
    spyAligned.benchmark.length >= 2 ? spyAligned.benchmark : [...spyReturnMap.values()],
  );
  const mdd = maxDrawdown(dailyList);
  const annRet = annualizedReturn(dailyList);
  const sharpe = sharpeRatio(dailyList, rf);

  // For realized mode, compute beta directly from realized portfolio series vs SPY
  const betaSpy =
    input.mode === "realized" && spyAligned.asset.length >= 5
      ? calculateBeta(spyAligned.asset, spyAligned.benchmark)
      : base.betaSpy;

  const factorSeries = buildFactorReturnSeries(input.etfHistories);
  const factors = runFactorRegression(portfolioMap, factorSeries);
  const riskContributions = computeRiskContributions(validHoldings, holdingReturnMaps);

  return {
    ...base,
    mode: input.mode,
    betaSpy,
    annualizedVolatility: vol,
    spyVolatility: spyVol,
    maxDrawdown: mdd,
    sharpeRatio: sharpe,
    riskFreeRate: rf,
    annualizedReturn: annRet,
    riskContributions,
    factors,
    dataPoints: dailyList.length,
  };
}
