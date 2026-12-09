"use server";

import { revalidatePath } from "next/cache";
import { getActiveSeason, requireAdmin } from "@/lib/auth";
import { normalizeSymbol } from "@/lib/prices";
import {
  createServerSupabaseClient,
  createServiceRoleClient,
  isSupabaseConfigured,
} from "@/lib/supabase/server";
import type { ParticipantKind } from "@/lib/supabase/types";

export interface ActionResult {
  ok: boolean;
  error?: string;
}

export async function setUserApprovalAction(
  profileId: string,
  isApproved: boolean,
): Promise<ActionResult> {
  const { configured } = await requireAdmin();
  if (!configured || !isSupabaseConfigured()) {
    return { ok: true };
  }

  const supabase = createServiceRoleClient() ?? (await createServerSupabaseClient());
  if (!supabase) return { ok: false, error: "שגיאת חיבור למסד הנתונים" };

  const { data: profile, error } = await supabase
    .from("profiles")
    .update({ is_approved: isApproved, updated_at: new Date().toISOString() })
    .eq("id", profileId)
    .select("id, display_name")
    .single();

  if (error || !profile) {
    return { ok: false, error: "עדכון אישור המשתמש נכשל" };
  }

  if (isApproved) {
    const season = await getActiveSeason();
    const { data: existing } = await supabase
      .from("participants")
      .select("id")
      .eq("season_id", season.id)
      .eq("user_id", profile.id)
      .maybeSingle();

    if (!existing) {
      await supabase.from("participants").insert({
        season_id: season.id,
        user_id: profile.id,
        name: profile.display_name,
        kind: "human",
      });
    }
  }

  revalidatePath("/admin");
  revalidatePath("/");
  return { ok: true };
}

export async function addParticipantAction(input: {
  name: string;
  kind: ParticipantKind;
}): Promise<ActionResult> {
  const { configured } = await requireAdmin();
  const cleanName = input.name.trim();
  if (!cleanName) return { ok: false, error: "יש להזין שם משתתף" };

  if (!configured || !isSupabaseConfigured()) {
    return { ok: true };
  }

  const season = await getActiveSeason();
  const supabase = createServiceRoleClient() ?? (await createServerSupabaseClient());
  if (!supabase) return { ok: false, error: "שגיאת חיבור למסד הנתונים" };

  const { error } = await supabase.from("participants").insert({
    season_id: season.id,
    name: cleanName,
    kind: input.kind,
  });

  if (error) {
    return { ok: false, error: "הוספת המשתתף נכשלה (ייתכן שכבר קיים שם זהה)" };
  }

  revalidatePath("/admin");
  revalidatePath("/");
  return { ok: true };
}

export async function updateSeasonDatesAction(input: {
  seasonId: string;
  h1LockAt: string;
  h1EntryDate: string;
  h2LockAt: string;
  h2EntryDate: string;
}): Promise<ActionResult> {
  const { configured } = await requireAdmin();
  if (!configured || !isSupabaseConfigured()) {
    return { ok: true };
  }

  const supabase = createServiceRoleClient() ?? (await createServerSupabaseClient());
  if (!supabase) return { ok: false, error: "שגיאת חיבור למסד הנתונים" };

  const { error } = await supabase
    .from("seasons")
    .update({
      h1_lock_at: input.h1LockAt,
      h1_entry_date: input.h1EntryDate,
      h2_lock_at: input.h2LockAt,
      h2_entry_date: input.h2EntryDate,
    })
    .eq("id", input.seasonId);

  if (error) {
    return { ok: false, error: "עדכון תאריכי העונה נכשל" };
  }

  revalidatePath("/admin");
  revalidatePath("/portfolio");
  revalidatePath("/");
  return { ok: true };
}

export async function overridePriceAction(input: {
  symbol: string;
  priceDate: string;
  manualPrice: number;
  yahooPrice?: number | null;
}): Promise<ActionResult> {
  const { configured } = await requireAdmin();
  const symbol = normalizeSymbol(input.symbol);
  if (!symbol) return { ok: false, error: "יש להזין סימול תקין" };
  if (!(input.manualPrice > 0)) return { ok: false, error: "המחיר חייב להיות חיובי" };
  if (!input.priceDate) return { ok: false, error: "יש לבחור תאריך" };

  if (!configured || !isSupabaseConfigured()) {
    return { ok: true };
  }

  const supabase = createServiceRoleClient() ?? (await createServerSupabaseClient());
  if (!supabase) return { ok: false, error: "שגיאת חיבור למסד הנתונים" };

  // Ensure instrument exists
  await supabase.from("instruments").upsert(
    {
      symbol,
      name: symbol,
      currency: symbol.endsWith(".TA") ? "ILA" : "USD",
      asset_type: "equity",
    },
    { onConflict: "symbol", ignoreDuplicates: true },
  );

  const fallbackClose = input.yahooPrice && input.yahooPrice > 0 ? input.yahooPrice : input.manualPrice;

  const { error } = await supabase.from("prices").upsert(
    {
      symbol,
      price_date: input.priceDate,
      close: fallbackClose,
      adj_close: fallbackClose,
      manual_price: input.manualPrice,
      source: "manual",
      updated_at: new Date().toISOString(),
    },
    { onConflict: "symbol,price_date" },
  );

  if (error) {
    return { ok: false, error: "שמירת המחיר הידני נכשלה" };
  }

  revalidatePath("/admin");
  return { ok: true };
}
