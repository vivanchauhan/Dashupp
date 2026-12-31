import { supabaseAdmin } from "@/lib/supabase-admin";
import { AdPlatform } from "@/types/campaign";

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes

/**
 * Reads cached ad metrics from Supabase if fresh; returns null on miss or if the table doesn't exist yet.
 */
export async function getCachedAdsPayload<T>(
  userId: string,
  provider: AdPlatform,
  dateRange: string,
): Promise<{ payload: T; syncedAt: string } | null> {
  try {
    const { data, error } = await supabaseAdmin
      .from("campaign_snapshots")
      .select("payload, synced_at")
      .eq("user_id", userId)
      .eq("provider", provider)
      .eq("date_range", dateRange)
      .single();

    if (error || !data) return null;

    const syncedTime = new Date(data.synced_at).getTime();
    if (Number.isNaN(syncedTime) || Date.now() - syncedTime > CACHE_TTL_MS) {
      return null;
    }

    return {
      payload: data.payload as T,
      syncedAt: data.synced_at,
    };
  } catch {
    return null;
  }
}

/**
 * Stores ad metrics in Supabase cache; silently no-ops if the table hasn't been created yet.
 */
export async function setCachedAdsPayload<T>(
  userId: string,
  provider: AdPlatform,
  dateRange: string,
  payload: T,
): Promise<void> {
  try {
    await supabaseAdmin.from("campaign_snapshots").upsert(
      {
        user_id: userId,
        provider,
        date_range: dateRange,
        payload,
        synced_at: new Date().toISOString(),
      },
      { onConflict: "user_id,provider,date_range" },
    );
  } catch {
    // Graceful no-op when campaign_snapshots table is not yet migrated.
  }
}
