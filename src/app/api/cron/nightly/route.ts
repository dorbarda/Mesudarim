import { NextResponse, type NextRequest } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { isLocked } from "@/lib/rules";
import {
  lockHalfAndCaptureEntryPrices,
  syncPricesAndSnapshots,
} from "@/lib/sync";
import type { SeasonRow } from "@/lib/supabase/types";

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

  const lockResults = [];
  if (seasonData) {
    const season = seasonData as SeasonRow;
    const now = new Date();
    if (isLocked(now, new Date(season.h1_lock_at))) {
      lockResults.push(await lockHalfAndCaptureEntryPrices(season.id, 1));
    }
    if (isLocked(now, new Date(season.h2_lock_at))) {
      lockResults.push(await lockHalfAndCaptureEntryPrices(season.id, 2));
    }
  }

  const sync = await syncPricesAndSnapshots(seasonData?.id);

  return NextResponse.json({
    ok: sync.ok,
    ranAt: new Date().toISOString(),
    lockResults,
    sync,
  });
}
