import { supabaseAdmin } from "@/lib/supabase-admin";
import { decryptToken, encryptToken } from "@/lib/crypto";

type GoogleTokenResult =
  | { success: true; accessToken: string; customerId: string | null }
  | {
      success: false;
      error: string;
      status: number;
      reconnectRequired?: boolean;
      details?: unknown;
    };

type GoogleCustomerListResult =
  | {
      success: true;
      customerIds: string[];
      selectedCustomerId: string | null;
    }
  | {
      success: false;
      error: string;
      status: number;
      reconnectRequired?: boolean;
      details?: unknown;
    };

type GoogleCustomerSaveResult =
  | { success: true; customerId: string }
  | {
      success: false;
      error: string;
      status: number;
      reconnectRequired?: boolean;
      details?: unknown;
    };

const TOKEN_EXPIRY_BUFFER_MS = 60_000;

/**
 * Loads the user's Google Ads integration and refreshes the OAuth access token if expired.
 */
export async function getValidGoogleIntegration(
  userId: string,
): Promise<GoogleTokenResult> {
  const { data, error: dbError } = await supabaseAdmin
    .from("integrations")
    .select("access_token, refresh_token, expires_at, customer_id, connected")
    .eq("user_id", userId)
    .eq("provider", "google")
    .single();

  if (dbError || !data) {
    return { success: false, error: "No Google integration found", status: 404 };
  }

  if (!data.connected) {
    return {
      success: false,
      error: "Google integration is disconnected",
      status: 400,
      reconnectRequired: true,
    };
  }

  const isExpired =
    typeof data.expires_at === "number" &&
    Date.now() >= data.expires_at - TOKEN_EXPIRY_BUFFER_MS;

  if (!isExpired && data.access_token) {
    return {
      success: true,
      accessToken: decryptToken(data.access_token),
      customerId: data.customer_id ?? null,
    };
  }

  if (!data.refresh_token) {
    if (data.access_token) {
      return {
        success: true,
        accessToken: decryptToken(data.access_token),
        customerId: data.customer_id ?? null,
      };
    }

    return {
      success: false,
      error: "Google refresh token missing — reconnect required",
      status: 401,
      reconnectRequired: true,
    };
  }

  const refreshRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      refresh_token: decryptToken(data.refresh_token),
      grant_type: "refresh_token",
    }),
  });

  const refreshData = await refreshRes.json();

  if (!refreshRes.ok || !refreshData.access_token) {
    return {
      success: false,
      error: "Failed to refresh Google access token",
      status: 401,
      reconnectRequired: true,
      details: refreshData,
    };
  }

  const newExpiresAt = Date.now() + (refreshData.expires_in ?? 3600) * 1000;

  await supabaseAdmin
    .from("integrations")
    .update({
      access_token: encryptToken(refreshData.access_token),
      expires_at: newExpiresAt,
    })
    .eq("user_id", userId)
    .eq("provider", "google");

  return {
    success: true,
    accessToken: refreshData.access_token,
    customerId: data.customer_id ?? null,
  };
}

/**
 * Lists all accessible Google Ads customer IDs for the authenticated user.
 */
export async function listAccessibleGoogleCustomers(
  userId: string,
): Promise<GoogleCustomerListResult> {
  const tokenResult = await getValidGoogleIntegration(userId);
  if (!tokenResult.success) {
    return tokenResult;
  }

  const res = await fetch(
    "https://googleads.googleapis.com/v18/customers:listAccessibleCustomers",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenResult.accessToken}`,
        "developer-token": process.env.GOOGLE_ADS_DEVELOPER_TOKEN!,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({}),
    },
  );

  const text = await res.text();
  let apiData: { resourceNames?: string[] };
  try {
    apiData = JSON.parse(text);
  } catch {
    return {
      success: false,
      error: "Invalid JSON from Google",
      status: 500,
      details: text,
    };
  }

  if (!res.ok) {
    return {
      success: false,
      error: "Google API error",
      status: res.status,
      reconnectRequired: res.status === 401,
      details: apiData,
    };
  }

  const customerIds = (apiData.resourceNames ?? [])
    .map((name) => name.split("/")[1])
    .filter(Boolean);

  return {
    success: true,
    customerIds,
    selectedCustomerId: tokenResult.customerId,
  };
}

/**
 * Saves the selected Google Ads customer ID for the user.
 */
export async function saveGoogleCustomerId(
  userId: string,
  customerId: string,
): Promise<GoogleCustomerSaveResult> {
  const trimmed = customerId.trim();
  if (!trimmed) {
    return { success: false, error: "Invalid customerId", status: 400 };
  }

  const { error: updateError } = await supabaseAdmin
    .from("integrations")
    .update({ customer_id: trimmed })
    .eq("user_id", userId)
    .eq("provider", "google");

  if (updateError) {
    return {
      success: false,
      error: "Failed to save customer ID",
      status: 500,
      details: updateError.message,
    };
  }

  return { success: true, customerId: trimmed };
}

/**
 * Fetches accessible Google Ads customer IDs and stores the first one if none is selected.
 */
export async function fetchAndStoreGoogleCustomer(
  userId: string,
): Promise<GoogleCustomerSaveResult> {
  const listResult = await listAccessibleGoogleCustomers(userId);
  if (!listResult.success) {
    return listResult;
  }

  if (listResult.customerIds.length === 0) {
    return { success: false, error: "No customers found", status: 400 };
  }

  const customerId =
    listResult.selectedCustomerId &&
    listResult.customerIds.includes(listResult.selectedCustomerId)
      ? listResult.selectedCustomerId
      : listResult.customerIds[0];

  return saveGoogleCustomerId(userId, customerId);
}
