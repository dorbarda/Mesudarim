"use server";

import { revalidatePath } from "next/cache";
import { getActiveSeason, requireAdmin } from "@/lib/auth";
import { normalizeSymbol } from "@/lib/prices";
import {
  createServerSupabaseClient,
  createServiceRoleClient,
  isSupabaseConfigured,
} from "@/lib/supabase/server";
import {
  lockHalfAndCaptureEntryPrices,
  syncPricesAndSnapshots,
} from "@/lib/sync";
import { generateAgentApiKey } from "@/lib/agent-auth";
import type { AgentApiKeyRow, ParticipantKind } from "@/lib/supabase/types";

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
  h2OpenAt?: string;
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
      ...(input.h2OpenAt ? { h2_open_at: input.h2OpenAt } : {}),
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

export async function runNightlySyncAction(): Promise<
  ActionResult & { summary?: string }
> {
  const { configured } = await requireAdmin();
  if (!configured || !isSupabaseConfigured()) {
    return { ok: true, summary: "מצב דמו — סנכרון מדומה הושלם" };
  }

  const season = await getActiveSeason();
  const res = await syncPricesAndSnapshots(season.id);
  revalidatePath("/");
  revalidatePath("/stocks");
  revalidatePath("/admin");

  if (!res.ok) {
    return { ok: false, error: res.errors[0] ?? "הסנכרון נכשל" };
  }

  return {
    ok: true,
    summary: `סונכרנו ${res.symbolsSynced} ניירות (${res.priceRowsUpserted} שורות מחיר), ${res.quotesUpdated} ציטוטים ו-${res.snapshotsUpserted} צילומים יומיים.`,
  };
}

export async function lockHalfAction(
  half: 1 | 2,
  force = false,
): Promise<ActionResult & { summary?: string }> {
  const { configured } = await requireAdmin();
  if (!configured || !isSupabaseConfigured()) {
    return { ok: true, summary: `מצב דמו — H${half} ננעל` };
  }

  const season = await getActiveSeason();
  const res = await lockHalfAndCaptureEntryPrices(season.id, half, { force });
  revalidatePath("/");
  revalidatePath("/portfolio");
  revalidatePath("/stocks");
  revalidatePath("/admin");

  if (!res.ok) {
    return { ok: false, error: res.error ?? "נעילת החצי נכשלה" };
  }

  return {
    ok: true,
    summary: `ננעלו ${res.portfoliosLocked} תיקים ונקלטו ${res.entryPricesCaptured} מחירי כניסה ל-H${half}.`,
  };
}

export async function recordDelistingAction(input: {
  symbol: string;
  freezeDate: string;
  lastPrice: number;
  reason?: string;
}): Promise<ActionResult> {
  const { configured } = await requireAdmin();
  const symbol = normalizeSymbol(input.symbol);
  if (!symbol) return { ok: false, error: "יש להזין סימול תקין" };
  if (!(input.lastPrice > 0)) return { ok: false, error: "המחיר האחרון חייב להיות חיובי" };
  if (!input.freezeDate) return { ok: false, error: "יש לבחור תאריך הקפאה" };

  if (!configured || !isSupabaseConfigured()) {
    return { ok: true };
  }

  const supabase = createServiceRoleClient() ?? (await createServerSupabaseClient());
  if (!supabase) return { ok: false, error: "שגיאת חיבור למסד הנתונים" };

  await supabase.from("instruments").upsert(
    {
      symbol,
      name: symbol,
      currency: symbol.endsWith(".TA") ? "ILA" : "USD",
      asset_type: "equity",
    },
    { onConflict: "symbol", ignoreDuplicates: true },
  );

  const { error } = await supabase.from("delistings").upsert(
    {
      symbol,
      freeze_date: input.freezeDate,
      last_price: input.lastPrice,
      reason: input.reason?.trim() || null,
    },
    { onConflict: "symbol" },
  );

  if (error) {
    return { ok: false, error: "שמירת ההקפאה נכשלה" };
  }

  revalidatePath("/");
  revalidatePath("/stocks");
  revalidatePath("/admin");
  return { ok: true };
}

export async function upsertMarketUniverseItemAction(input: {
  symbol: string;
  groupName: "indices" | "sectors" | "factors";
  hebrewName: string;
  displayOrder: number;
}): Promise<ActionResult> {
  const { configured } = await requireAdmin();
  const symbol = normalizeSymbol(input.symbol);
  const hebrewName = input.hebrewName.trim();
  if (!symbol || !hebrewName) {
    return { ok: false, error: "יש להזין סימול ושם בעברית" };
  }

  if (!configured || !isSupabaseConfigured()) {
    return { ok: true };
  }

  const supabase = createServiceRoleClient() ?? (await createServerSupabaseClient());
  if (!supabase) return { ok: false, error: "שגיאת חיבור למסד הנתונים" };

  await supabase.from("instruments").upsert(
    {
      symbol,
      name: hebrewName,
      currency: symbol.endsWith(".TA") ? "ILS" : "USD",
      asset_type: symbol.startsWith("^") ? "index" : symbol.endsWith("-USD") ? "crypto" : "etf",
    },
    { onConflict: "symbol", ignoreDuplicates: true },
  );

  const { error } = await supabase.from("market_universe").upsert(
    {
      symbol,
      group_name: input.groupName,
      hebrew_name: hebrewName,
      display_order: input.displayOrder,
    },
    { onConflict: "symbol" },
  );

  if (error) {
    return { ok: false, error: "שמירת הסימול ברשימת מצב השוק נכשלה" };
  }

  revalidatePath("/market");
  revalidatePath("/admin");
  return { ok: true };
}

export async function deleteMarketUniverseItemAction(
  symbol: string,
): Promise<ActionResult> {
  const { configured } = await requireAdmin();
  if (!configured || !isSupabaseConfigured()) {
    return { ok: true };
  }

  const supabase = createServiceRoleClient() ?? (await createServerSupabaseClient());
  if (!supabase) return { ok: false, error: "שגיאת חיבור למסד הנתונים" };

  const { error } = await supabase
    .from("market_universe")
    .delete()
    .eq("symbol", symbol);

  if (error) {
    return { ok: false, error: "מחיקת הסימול נכשלה" };
  }

  revalidatePath("/market");
  revalidatePath("/admin");
  return { ok: true };
}

export async function toggleParticipantHiddenAction(
  participantId: string,
  isHidden: boolean,
): Promise<ActionResult> {
  const { configured } = await requireAdmin();
  if (!configured || !isSupabaseConfigured()) {
    return { ok: true };
  }

  const supabase = createServiceRoleClient() ?? (await createServerSupabaseClient());
  if (!supabase) return { ok: false, error: "שגיאת חיבור למסד הנתונים" };

  const { error } = await supabase
    .from("participants")
    .update({ is_hidden: isHidden })
    .eq("id", participantId);

  if (error) {
    return { ok: false, error: "עדכון מצב החשיפה נכשל" };
  }

  revalidatePath("/admin");
  revalidatePath("/");
  revalidatePath("/stocks");
  revalidatePath("/compare");
  revalidatePath(`/participants/${participantId}`);
  return { ok: true };
}

export async function createAgentApiKeyAction(
  participantId: string,
  label = "Muse API Key",
): Promise<ActionResult & { rawKey?: string; keyRow?: AgentApiKeyRow }> {
  const { configured } = await requireAdmin();
  const cleanLabel = label.trim() || "Muse API Key";
  const { rawKey, keyHash, keyPrefix } = generateAgentApiKey();

  if (!configured || !isSupabaseConfigured()) {
    return {
      ok: true,
      rawKey,
      keyRow: {
        id: `demo-key-${Date.now()}`,
        participant_id: participantId,
        label: cleanLabel,
        key_prefix: keyPrefix,
        is_active: true,
        last_used_at: null,
        created_at: new Date().toISOString(),
      },
    };
  }

  const supabase = createServiceRoleClient() ?? (await createServerSupabaseClient());
  if (!supabase) return { ok: false, error: "שגיאת חיבור למסד הנתונים" };

  const { data, error } = await supabase
    .from("agent_api_keys")
    .insert({
      participant_id: participantId,
      label: cleanLabel,
      key_hash: keyHash,
      key_prefix: keyPrefix,
      is_active: true,
    })
    .select("id, participant_id, label, key_prefix, is_active, last_used_at, created_at")
    .single();

  if (error || !data) {
    return { ok: false, error: "יצירת מפתח ה-API נכשלה" };
  }

  revalidatePath("/admin");
  return {
    ok: true,
    rawKey,
    keyRow: data as AgentApiKeyRow,
  };
}

export async function revokeAgentApiKeyAction(keyId: string): Promise<ActionResult> {
  const { configured } = await requireAdmin();
  if (!configured || !isSupabaseConfigured()) {
    return { ok: true };
  }

  const supabase = createServiceRoleClient() ?? (await createServerSupabaseClient());
  if (!supabase) return { ok: false, error: "שגיאת חיבור למסד הנתונים" };

  const { error } = await supabase
    .from("agent_api_keys")
    .update({ is_active: false })
    .eq("id", keyId);

  if (error) {
    return { ok: false, error: "ביטול המפתח נכשל" };
  }

  revalidatePath("/admin");
  return { ok: true };
}
