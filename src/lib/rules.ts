export type Holding = { symbol: string; weight: number };
export type Rules = { maxStocks: number; maxWeight: number; totalWeight: number };
export type RuleError = { code: string; message: string };
export type ValidationResult = {
  ok: boolean;
  errors: RuleError[];
  /** totalWeight - sum, rounded to 2 decimals. Positive = missing, negative = over. */
  remaining: number;
};

export const DEFAULT_RULES: Rules = { maxStocks: 10, maxWeight: 20, totalWeight: 100 };

const round2 = (x: number) => Math.round(x * 100) / 100;

export function validatePortfolio(
  holdings: Holding[],
  rules: Rules = DEFAULT_RULES,
): ValidationResult {
  const errors: RuleError[] = [];

  if (holdings.length > rules.maxStocks) {
    errors.push({
      code: "too_many_stocks",
      message: `ניתן לבחור עד ${rules.maxStocks} מניות`,
    });
  }

  const seen = new Set<string>();
  const dups = new Set<string>();
  for (const h of holdings) {
    const key = h.symbol.trim().toUpperCase();
    if (seen.has(key)) dups.add(key);
    seen.add(key);

    if (!(h.weight > 0)) {
      errors.push({
        code: "weight_not_positive",
        message: `המשקל של ${h.symbol} חייב להיות גדול מ-0%`,
      });
    } else if (h.weight > rules.maxWeight) {
      errors.push({
        code: "weight_too_high",
        message: `המשקל של ${h.symbol} לא יכול לעבור ${rules.maxWeight}%`,
      });
    }
  }
  for (const s of dups) {
    errors.push({ code: "duplicate_symbol", message: `המניה ${s} מופיעה יותר מפעם אחת` });
  }

  const sum = holdings.reduce((a, h) => a + h.weight, 0);
  const remaining = round2(rules.totalWeight - sum);
  if (Math.abs(remaining) > 1e-9) {
    errors.push({
      code: "sum_not_100",
      message:
        remaining > 0
          ? `חסרים ${remaining}% ל-${rules.totalWeight}%`
          : `עברתם את ${rules.totalWeight}% ב-${-remaining}%`,
    });
  }

  return { ok: errors.length === 0, errors, remaining };
}

export function isLocked(now: Date, lockAt: Date): boolean {
  return now.getTime() >= lockAt.getTime();
}
