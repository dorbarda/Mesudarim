import type { LeaderboardEntry, LeaderboardHighlights } from "@/lib/competition";
import { formatDateIL, formatPercent } from "@/lib/format";

export interface WhatsappSummaryInput {
  year: number;
  asOfDate: Date | string;
  entries: LeaderboardEntry[];
  highlights: LeaderboardHighlights;
  siteUrl?: string;
}

/**
 * Generates a concise, WhatsApp-formatted Hebrew weekly competition summary (PRD §9 Stage 5).
 * Uses clean text formatting (*bold*) without clutter.
 */
export function generateWhatsappSummary(input: WhatsappSummaryInput): string {
  const dateLabel = formatDateIL(input.asOfDate);
  const competitors = input.entries
    .filter((e) => e.kind !== "benchmark" && e.totalReturn !== null)
    .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));

  const benchmarks = input.entries.filter(
    (e) => e.kind === "benchmark" && e.totalReturn !== null,
  );

  const lines: string[] = [];
  lines.push(`*סיכום מסודרים ${input.year} (${dateLabel})*`);
  lines.push("");

  if (competitors.length === 0) {
    lines.push("עדיין אין נתוני תשואה פעילים.");
  } else {
    lines.push("*צמרת הטבלה:*");
    for (const c of competitors.slice(0, 5)) {
      const ret = formatPercent(c.totalReturn!);
      const deltaStr =
        c.rankDelta && c.rankDelta > 0
          ? ` (▲${c.rankDelta})`
          : c.rankDelta && c.rankDelta < 0
            ? ` (▼${Math.abs(c.rankDelta)})`
            : "";
      lines.push(`${c.rank}. ${c.name}: ${ret}${deltaStr}`);
    }

    // Biggest climber if any
    const climber = [...competitors]
      .filter((c) => (c.rankDelta ?? 0) > 0)
      .sort((a, b) => (b.rankDelta ?? 0) - (a.rankDelta ?? 0))[0];
    if (climber) {
      lines.push("");
      lines.push(`*העולה של העדכון:* ${climber.name} (▲${climber.rankDelta} מקומות)`);
    }
  }

  if (benchmarks.length > 0) {
    lines.push("");
    const benchStr = benchmarks
      .map((b) => `${b.name} ${formatPercent(b.totalReturn!)}`)
      .join(" | ");
    lines.push(`*מדדי ייחוס:* ${benchStr}`);
  }

  const best = input.highlights.bestStock;
  if (best && best.stockReturn !== null) {
    const holders = best.holders.map((h) => h.name).join(", ");
    lines.push("");
    lines.push(
      `*המניה המובילה:* ${best.symbol} (${formatPercent(best.stockReturn)}) – ${holders}`,
    );
  }

  const worst = input.highlights.worstStock;
  if (
    worst &&
    worst.stockReturn !== null &&
    worst.symbol !== best?.symbol
  ) {
    const holders = worst.holders.map((h) => h.name).join(", ");
    lines.push(
      `*המניה החלשה:* ${worst.symbol} (${formatPercent(worst.stockReturn)}) – ${holders}`,
    );
  }

  if (input.siteUrl) {
    lines.push("");
    lines.push(`לטבלה המלאה: ${input.siteUrl}`);
  }

  return lines.join("\n");
}
