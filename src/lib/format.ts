/**
 * Formatting helpers per docs/DESIGN.md §3:
 * - Percentages: 2 decimal places with explicit + or U+2212 minus (−)
 * - Dates: DD.MM.YYYY (e.g. 31.12.2026)
 * - Prices: in native currency; TASE (ILA) displayed in agorot
 */

export function formatPercent(fraction: number, options?: { showPlus?: boolean }): string {
  const showPlus = options?.showPlus ?? true;
  const pct = Math.round(fraction * 10000) / 100;
  if (Math.abs(pct) < 0.005) {
    return "0.00%";
  }
  const sign = pct > 0 ? (showPlus ? "+" : "") : "−";
  return `${sign}${Math.abs(pct).toFixed(2)}%`;
}

export function formatNumber(value: number, decimals = 2): string {
  return value.toFixed(decimals);
}

export function formatDateIL(input: Date | string): string {
  const d = typeof input === "string" ? new Date(input) : input;
  const day = d.getDate();
  const month = d.getMonth() + 1;
  const year = d.getFullYear();
  return `${day}.${month}.${year}`;
}

export function formatDateTimeIL(input: Date | string): string {
  const d = typeof input === "string" ? new Date(input) : input;
  const formatter = new Intl.DateTimeFormat("he-IL", {
    timeZone: "Asia/Jerusalem",
    day: "numeric",
    month: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return formatter.format(d);
}

export function formatPrice(price: number, currency: string): string {
  if (currency === "GBp" || currency.toUpperCase() === "GBX") {
    return `${price.toLocaleString("en-US", { maximumFractionDigits: 2 })}p`;
  }
  const upper = currency.toUpperCase();
  if (upper === "ILA" || upper === "AGOROT") {
    return `${price.toLocaleString("en-US", { maximumFractionDigits: 1 })} אג'`;
  }
  if (upper === "ILS") {
    return `₪${price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (upper === "USD") {
    return `$${price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `${price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${upper}`;
}

export function formatCountdown(now: Date, lockAt: Date): string {
  const diffMs = lockAt.getTime() - now.getTime();
  if (diffMs <= 0) return "התיק נעול";

  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days >= 2) return `ננעל בעוד ${days} ימים`;
  if (days === 1) return hours > 0 ? `ננעל בעוד יום ו-${hours} שעות` : "ננעל בעוד יום אחד";
  if (hours >= 1) return `ננעל בעוד ${hours} שעות ו-${minutes} דקות`;
  return `ננעל בעוד ${Math.max(1, minutes)} דקות`;
}
