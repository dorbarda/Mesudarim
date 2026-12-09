"use server";

import { revalidatePath } from "next/cache";
import { getActiveSeason, requireApprovedUser } from "@/lib/auth";
import { isLocked, validatePortfolio } from "@/lib/rules";
import {
  createServerSupabaseClient,
  createServiceRoleClient,
  isSupabaseConfigured,
} from "@/lib/supabase/server";
import type { AssetType, PortfolioStatus } from "@/lib/supabase/types";

export interface SaveHoldingInput {
  symbol: string;
  name: string;
  exchange: string | null;
  currency: string;
  assetType: AssetType;
  sector: string | null;
  country: string | null;
  weight: number;
}

export interface SavePortfolioResult {
  ok: boolean;
  status?: PortfolioStatus;
  error?: string;
}

export async function savePortfolioAction(input: {
  mode: "draft" | "submitted";
  half: 1 | 2;
  targetParticipantId?: string;
  holdings: SaveHoldingInput[];
}): Promise<SavePortfolioResult> {
  const { configured, profile } = await requireApprovedUser();
  const season = await getActiveSeason();
  const rules = {
    maxStocks: season.max_stocks,
    maxWeight: season.max_weight,
    totalWeight: season.total_weight,
  };

  const lockAt = new Date(input.half === 1 ? season.h1_lock_at : season.h2_lock_at);
  const isAdminEditingOther =
    Boolean(input.targetParticipantId) && profile.is_admin;

  if (!isAdminEditingOther && !profile.is_admin && isLocked(new Date(), lockAt)) {
    return { ok: false, error: "מועד הנעילה עבר — לא ניתן לערוך את התיק" };
  }

  const normalizedHoldings = input.holdings.map((h) => ({
    ...h,
    symbol: h.symbol.trim().toUpperCase(),
    weight: Math.round(Number(h.weight) * 100) / 100,
  }));

  if (input.mode === "submitted") {
    const validation = validatePortfolio(
      normalizedHoldings.map((h) => ({ symbol: h.symbol, weight: h.weight })),
      rules,
    );
    if (!validation.ok) {
      return {
        ok: false,
        error: validation.errors[0]?.message ?? "התיק לא עומד בחוקי התחרות",
      };
    }
  } else {
    // Draft still requires valid positive weights <= 100 and no duplicate symbols
    const seen = new Set<string>();
    for (const h of normalizedHoldings) {
      if (!h.symbol) return { ok: false, error: "סימול לא תקין" };
      if (seen.has(h.symbol)) {
        return { ok: false, error: `המניה ${h.symbol} מופיעה יותר מפעם אחת` };
      }
      seen.add(h.symbol);
      if (!(h.weight > 0) || h.weight > 100) {
        return { ok: false, error: `המשקל של ${h.symbol} חייב להיות בין 0.01% ל-100%` };
      }
    }
  }

  // Demo mode (no Supabase env configured)
  if (!configured || !isSupabaseConfigured()) {
    return { ok: true, status: input.mode };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { ok: false, error: "לא ניתן להתחבר למסד הנתונים" };
  }

  // Resolve target participant
  let participantId = input.targetParticipantId;
  if (participantId && !profile.is_admin) {
    return { ok: false, error: "אין הרשאה לערוך תיק של משתתף אחר" };
  }

  if (!participantId) {
    const { data: existingParticipant } = await supabase
      .from("participants")
      .select("id")
      .eq("season_id", season.id)
      .eq("user_id", profile.id)
      .maybeSingle();

    if (existingParticipant) {
      participantId = existingParticipant.id;
    } else {
      const writer = createServiceRoleClient() ?? supabase;
      const { data: created, error: createPartErr } = await writer
        .from("participants")
        .insert({
          season_id: season.id,
          user_id: profile.id,
          name: profile.display_name,
          kind: "human",
        })
        .select("id")
        .single();

      if (createPartErr || !created) {
        return { ok: false, error: "לא הצלחנו ליצור רשומת משתתף בעונה הנוכחית" };
      }
      participantId = created.id;
    }
  }

  // Ensure instruments exist in instruments table before inserting holdings FK
  if (normalizedHoldings.length > 0) {
    const instrumentWriter = createServiceRoleClient() ?? supabase;
    const { error: instErr } = await instrumentWriter.from("instruments").upsert(
      normalizedHoldings.map((h) => ({
        symbol: h.symbol,
        name: h.name || h.symbol,
        exchange: h.exchange,
        currency: h.currency || (h.symbol.endsWith(".TA") ? "ILA" : "USD"),
        asset_type: h.assetType || "equity",
        sector: h.sector,
        country: h.country,
      })),
      { onConflict: "symbol" },
    );

    if (instErr) {
      return { ok: false, error: "שגיאה בשמירת פרטי ניירות הערך" };
    }
  }

  // Upsert portfolio row first as draft (so holdings can be updated before submit trigger fires)
  const { data: portfolio, error: poErr } = await supabase
    .from("portfolios")
    .upsert(
      {
        participant_id: participantId,
        half: input.half,
        status: "draft",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "participant_id,half" },
    )
    .select("id")
    .single();

  if (poErr || !portfolio) {
    return { ok: false, error: "שגיאה בפתיחת התיק לשמירה" };
  }

  // Replace holdings atomically (delete old, insert new)
  const { error: delErr } = await supabase
    .from("holdings")
    .delete()
    .eq("portfolio_id", portfolio.id);

  if (delErr) {
    return { ok: false, error: "שגיאה בעדכון רשימת המניות" };
  }

  if (normalizedHoldings.length > 0) {
    const { error: insErr } = await supabase.from("holdings").insert(
      normalizedHoldings.map((h) => ({
        portfolio_id: portfolio.id,
        symbol: h.symbol,
        weight: h.weight,
      })),
    );

    if (insErr) {
      return { ok: false, error: "שגיאה בשמירת המניות בתיק" };
    }
  }

  // If submitting, flip status -> submitted (which also runs the DB trigger!)
  if (input.mode === "submitted") {
    const { error: subErr } = await supabase
      .from("portfolios")
      .update({
        status: "submitted",
        submitted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", portfolio.id);

    if (subErr) {
      return { ok: false, error: "שגיאה בהגשת התיק — ודאו שכל החוקים מתקיימים" };
    }
  }

  revalidatePath("/portfolio");
  revalidatePath("/");
  revalidatePath("/admin");

  return { ok: true, status: input.mode };
}
