import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/server";

export interface AuthenticatedAgent {
  keyId: string;
  participantId: string;
  seasonId: string;
  name: string;
  kind: string;
}

export function hashApiKey(rawKey: string): string {
  return createHash("sha256").update(rawKey).digest("hex");
}

export function generateAgentApiKey(): {
  rawKey: string;
  keyHash: string;
  keyPrefix: string;
} {
  const secret = randomBytes(24).toString("hex");
  const rawKey = `msd_${secret}`;
  return {
    rawKey,
    keyHash: hashApiKey(rawKey),
    keyPrefix: `${rawKey.slice(0, 10)}…`,
  };
}

export async function authenticateAgentRequest(
  request: NextRequest,
): Promise<AuthenticatedAgent | null> {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token || !token.startsWith("msd_")) return null;

  const supabase = createServiceRoleClient();
  if (!supabase) return null;

  const keyHash = hashApiKey(token);
  const { data } = await supabase
    .from("agent_api_keys")
    .select(
      "id, participant_id, is_active, participants(id, season_id, name, kind)",
    )
    .eq("key_hash", keyHash)
    .eq("is_active", true)
    .maybeSingle();

  if (!data) return null;
  const participant = Array.isArray(data.participants)
    ? data.participants[0]
    : data.participants;
  if (!participant || participant.kind !== "active_bot") return null;

  // Update last_used_at (must be awaited so PostgREST executes the request)
  await supabase
    .from("agent_api_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", data.id);

  return {
    keyId: data.id,
    participantId: participant.id,
    seasonId: participant.season_id,
    name: participant.name,
    kind: participant.kind,
  };
}
