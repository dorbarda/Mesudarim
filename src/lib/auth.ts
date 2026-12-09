import "server-only";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/supabase/server";
import type { ProfileRow, SeasonRow } from "@/lib/supabase/types";

export const DEFAULT_SEASON_2027: SeasonRow = {
  id: "demo-season-2027",
  year: 2027,
  max_stocks: 10,
  max_weight: 20,
  total_weight: 100,
  h1_lock_at: "2026-12-31T22:00:00+02:00",
  h1_entry_date: "2026-12-31",
  h2_open_at: "2027-06-15T00:00:00+03:00",
  h2_lock_at: "2027-06-30T22:00:00+03:00",
  h2_entry_date: "2027-06-30",
  is_active: true,
};

export const DEMO_ADMIN_PROFILE: ProfileRow = {
  id: "demo-dor",
  email: "dor@mesudarim.local",
  display_name: "דור (מצב דמו)",
  avatar_url: null,
  is_admin: true,
  is_approved: true,
  created_at: "2026-12-09T00:00:00Z",
};

export interface AuthContext {
  configured: boolean;
  profile: ProfileRow | null;
}

export async function getAuthContext(): Promise<AuthContext> {
  await connection();

  if (!isSupabaseConfigured()) {
    return { configured: false, profile: DEMO_ADMIN_PROFILE };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { configured: false, profile: DEMO_ADMIN_PROFILE };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { configured: true, profile: null };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, email, display_name, avatar_url, is_admin, is_approved, created_at")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile) {
    return {
      configured: true,
      profile: {
        id: user.id,
        email: user.email ?? null,
        display_name:
          (user.user_metadata?.full_name as string | undefined) ??
          user.email?.split("@")[0] ??
          "משתתף",
        avatar_url: (user.user_metadata?.avatar_url as string | undefined) ?? null,
        is_admin: false,
        is_approved: false,
        created_at: user.created_at,
      },
    };
  }

  return { configured: true, profile: profile as ProfileRow };
}

export async function requireApprovedUser(): Promise<{
  configured: boolean;
  profile: ProfileRow;
}> {
  const ctx = await getAuthContext();
  if (!ctx.profile) {
    redirect("/login");
  }
  if (!ctx.profile.is_approved && !ctx.profile.is_admin) {
    redirect("/pending");
  }
  return { configured: ctx.configured, profile: ctx.profile };
}

export async function requireAdmin(): Promise<{
  configured: boolean;
  profile: ProfileRow;
}> {
  const res = await requireApprovedUser();
  if (!res.profile.is_admin) {
    redirect("/");
  }
  return res;
}

export async function getActiveSeason(): Promise<SeasonRow> {
  if (!isSupabaseConfigured()) {
    return DEFAULT_SEASON_2027;
  }
  const supabase = await createServerSupabaseClient();
  if (!supabase) return DEFAULT_SEASON_2027;

  const { data } = await supabase
    .from("seasons")
    .select("*")
    .eq("is_active", true)
    .order("year", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!data) return DEFAULT_SEASON_2027;
  return {
    ...(data as SeasonRow),
    max_stocks: Number(data.max_stocks),
    max_weight: Number(data.max_weight),
    total_weight: Number(data.total_weight),
  };
}
