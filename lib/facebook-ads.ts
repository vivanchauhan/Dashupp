import { supabaseAdmin } from "@/lib/supabase-admin";
import { decryptToken, encryptToken } from "@/lib/crypto";

export type FacebookAdAccount = {
  id: string;
  name: string;
};

type FbAccountsResult =
  | {
      success: true;
      accounts: FacebookAdAccount[];
      selectedAccountId: string | null;
    }
  | {
      success: false;
      error: string;
      status: number;
      reconnectRequired?: boolean;
      details?: unknown;
    };

type FbSaveResult =
  | { success: true; adAccountId: string }
  | { success: false; error: string; status: number; details?: unknown };

export function normalizeFacebookToken(rawToken: unknown): string {
  let token = rawToken;

  if (typeof token === "object" && token !== null) {
    token = (token as { access_token?: string; provider_token?: string })
      .access_token ?? (token as { provider_token?: string }).provider_token;
  }

  if (typeof token === "string") {
    const trimmed = token.trim();
    if (trimmed.startsWith("enc:v1:")) {
      token = decryptToken(trimmed);
    } else if (trimmed.startsWith("{")) {
      try {
        const parsed = JSON.parse(trimmed) as { access_token?: string };
        token = parsed.access_token ?? trimmed;
      } catch {
        token = trimmed;
      }
    }
  }

  return String(token ?? "")
    .trim()
    .replace(/^Bearer\s+/i, "")
    .replace(/^["']+|["']+$/g, "");
}

/**
 * Upgrades a short-lived Meta user token to a long-lived (~60 day) token when app credentials are present.
 */
export async function exchangeForLongLivedFacebookToken(
  shortLivedToken: string,
): Promise<{ accessToken: string; expiresAt: number | null }> {
  const appId =
    process.env.FACEBOOK_APP_ID || process.env.NEXT_PUBLIC_FACEBOOK_APP_ID;
  const appSecret = process.env.FACEBOOK_APP_SECRET;

  if (!appId || !appSecret) {
    return { accessToken: shortLivedToken, expiresAt: null };
  }

  const url = new URL("https://graph.facebook.com/v18.0/oauth/access_token");
  url.searchParams.set("grant_type", "fb_exchange_token");
  url.searchParams.set("client_id", appId);
  url.searchParams.set("client_secret", appSecret);
  url.searchParams.set("fb_exchange_token", shortLivedToken);

  const res = await fetch(url, { cache: "no-store" });
  const data = await res.json();

  if (!res.ok || !data.access_token) {
    return { accessToken: shortLivedToken, expiresAt: null };
  }

  const expiresIn = Number(data.expires_in ?? 0);
  return {
    accessToken: String(data.access_token),
    expiresAt: expiresIn > 0 ? Date.now() + expiresIn * 1000 : null,
  };
}

/**
 * Lists accessible Facebook ad accounts for the authenticated user.
 */
export async function listFacebookAdAccounts(
  userId: string,
): Promise<FbAccountsResult> {
  const { data, error } = await supabaseAdmin
    .from("integrations")
    .select("access_token, customer_id, connected")
    .eq("user_id", userId)
    .eq("provider", "facebook")
    .single();

  if (error || !data) {
    return { success: false, error: "No Facebook integration found", status: 404 };
  }

  if (!data.connected) {
    return {
      success: false,
      error: "Facebook integration is disconnected",
      status: 400,
      reconnectRequired: true,
    };
  }

  const token = normalizeFacebookToken(data.access_token);
  if (!token || token === "undefined" || token === "null") {
    return {
      success: false,
      error: "Stored Facebook token is invalid",
      status: 401,
      reconnectRequired: true,
    };
  }

  const res = await fetch(
    "https://graph.facebook.com/v18.0/me/adaccounts?fields=id,name&limit=100",
    {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    },
  );

  const fbData = await res.json();
  if (!res.ok || fbData.error) {
    return {
      success: false,
      error: fbData.error?.message || "Unable to fetch Facebook ad accounts",
      status: 401,
      reconnectRequired: fbData.error?.code === 190,
      details: fbData.error,
    };
  }

  const accounts: FacebookAdAccount[] = (fbData.data ?? []).map(
    (a: { id?: string; name?: string }) => ({
      id: String(a.id ?? ""),
      name: String(a.name ?? a.id ?? "Unnamed Ad Account"),
    }),
  );

  return {
    success: true,
    accounts,
    selectedAccountId: data.customer_id ?? null,
  };
}

/**
 * Persists the user's selected Facebook ad account ID.
 */
export async function saveFacebookAdAccount(
  userId: string,
  adAccountId: string,
): Promise<FbSaveResult> {
  const trimmed = adAccountId.trim();
  if (!trimmed) {
    return { success: false, error: "Invalid adAccountId", status: 400 };
  }

  const { error } = await supabaseAdmin
    .from("integrations")
    .update({ customer_id: trimmed })
    .eq("user_id", userId)
    .eq("provider", "facebook");

  if (error) {
    return {
      success: false,
      error: "Failed to save Facebook ad account",
      status: 500,
      details: error.message,
    };
  }

  return { success: true, adAccountId: trimmed };
}

/**
 * Stores a Facebook OAuth token (encrypted if configured) and selects an ad account.
 */
export async function storeFacebookIntegration(
  userId: string,
  rawToken: string,
  expiresAt: number | null,
): Promise<FbSaveResult> {
  const cleanToken = normalizeFacebookToken(rawToken);
  const dotCount = (cleanToken.match(/\./g) || []).length;

  if (!cleanToken || dotCount >= 2 || cleanToken.startsWith("eyJ")) {
    return {
      success: false,
      error: `Invalid Meta access token format (length: ${cleanToken.length}, dots: ${dotCount}, prefix: ${cleanToken.slice(0, 4)}). Verify FACEBOOK_APP_ID and FACEBOOK_APP_SECRET in Vercel and redeploy.`,
      status: 400,
    };
  }

  const res = await fetch(
    `https://graph.facebook.com/v18.0/me/adaccounts?fields=id,name&limit=100`,
    {
      headers: { Authorization: `Bearer ${cleanToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    },
  );

  const fbData = await res.json();
  if (!res.ok || fbData.error) {
    return {
      success: false,
      error: fbData.error?.message || "Unable to fetch Facebook ad accounts",
      status: 401,
      details: fbData.error,
    };
  }

  const accounts = (fbData.data ?? []) as Array<{ id: string }>;
  if (accounts.length === 0) {
    return {
      success: false,
      error: "No Facebook ad accounts found on this Facebook profile",
      status: 404,
    };
  }

  const adAccountId = accounts[0].id;
  const { error } = await supabaseAdmin.from("integrations").upsert(
    {
      user_id: userId,
      provider: "facebook",
      access_token: encryptToken(cleanToken),
      expires_at: expiresAt,
      customer_id: adAccountId,
      connected: true,
    },
    { onConflict: "user_id,provider" },
  );

  if (error) {
    return {
      success: false,
      error: "DB update failed",
      status: 500,
      details: error.message,
    };
  }

  return { success: true, adAccountId };
}
