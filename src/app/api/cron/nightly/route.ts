import { NextResponse, type NextRequest } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isLocked } from "@/lib/rules";
import {
  lockHalfAndCaptureEntryPrices,
  storeDailySnapshotForSeason,
  syncPricesAndSnapshots,
} from "@/lib/sync";
import type { SeasonRow } from "@/lib/supabase/types";

export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");

  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createServiceRoleClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Supabase service role not configured" },
      { status: 500 },
    );
  }

  const { data: seasonData } = await supabase
    .from("seasons")
    .select("*")
    .eq("is_active", true)
    .order("year", { ascending: false })
    .limit(1)
    .maybeSingle();

  // 1. Sync latest historical closes & live quotes FIRST so entry_prices sees today's finalized close
  const sync = await syncPricesAndSnapshots(seasonData?.id, {
    skipSnapshot: true,
  });

  // 2. Lock portfolios & capture/upgrade entry_prices once lock time has passed
  const lockResults = [];
  let snapshotsUpserted = 0;

  if (seasonData) {
    const season = seasonData as SeasonRow;
    const now = new Date();
    const h1Locked = isLocked(now, new Date(season.h1_lock_at));
    if (h1Locked) {
      lockResults.push(await lockHalfAndCaptureEntryPrices(season.id, 1));
    }
    if (isLocked(now, new Date(season.h2_lock_at))) {
      lockResults.push(await lockHalfAndCaptureEntryPrices(season.id, 2));
    }

    // 3. Store today's daily_snapshots using freshly synced prices & locked entry_prices
    if (h1Locked) {
      snapshotsUpserted = await storeDailySnapshotForSeason(
        season.id,
        now.toISOString().slice(0, 10),
      );
    }
  }

  return NextResponse.json({
    ok: sync.ok,
    ranAt: new Date().toISOString(),
    lockResults,
    sync: {
      ...sync,
      snapshotsUpserted,
    },
  });
}
