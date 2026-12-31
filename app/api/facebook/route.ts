import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function POST(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { token: receivedToken } = await req.json();

    let token = receivedToken;

    if (typeof token === "object" && token !== null) {
      token = token.access_token ?? token.provider_token;
    }

    token = String(token ?? "")
      .trim()
      .replace(/^Bearer\s+/i, "")
      .replace(/^["']+|["']+$/g, "");

    console.log("FB TOKEN CHECK:", {
      tokenLength: token.length,
      tokenPrefix: token.slice(0, 4),
      hasSpaces: /\s/.test(token),
    });

    if (
      !token ||
      token === "undefined" ||
      token === "null" ||
      token === "[object Object]"
    ) {
      return NextResponse.json(
        {
          error: "Facebook access token was not received",
          reconnectRequired: true,
        },
        { status: 400 },
      );
    }

    const dotCount = (token.match(/\./g) || []).length;
    if (dotCount >= 2 || token.startsWith("eyJ")) {
      return NextResponse.json(
        {
          error: `Received a JWT instead of a Meta access token (prefix: ${token.slice(0, 4)}, dots: ${dotCount}). Use standalone Meta OAuth by setting FACEBOOK_APP_ID, FACEBOOK_APP_SECRET, and FACEBOOK_REDIRECT_URI in Vercel.`,
          reconnectRequired: true,
        },
        { status: 400 },
      );
    }

    // Fetch Facebook ad accounts using the fresh OAuth token.
    const res = await fetch(
      "https://graph.facebook.com/v18.0/me/adaccounts?fields=id,name",
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      },
    );

    const fbData = await res.json();

    if (!res.ok || fbData.error) {
      console.error("FB ACCOUNTS ERROR:", {
        status: res.status,
        error: fbData.error,
      });

      return NextResponse.json(
        {
          error: "Unable to fetch Facebook ad accounts",
          details: fbData.error?.message || "Facebook API request failed",
          facebookCode: fbData.error?.code,
          reconnectRequired: fbData.error?.code === 190,
        },
        { status: 401 },
      );
    }

    console.log("FB ACCOUNTS FOUND:", fbData.data?.length || 0);

    const accounts = fbData.data;

    if (!accounts || accounts.length === 0) {
      return NextResponse.json(
        { error: "No Facebook ad accounts found" },
        { status: 404 },
      );
    }

    const adAccountId = accounts[0].id;

    console.log("SELECTED ACCOUNT:", adAccountId);

    // Insert for new users or update the existing integration.
    const { data, error } = await supabaseAdmin
      .from("integrations")
      .upsert(
        {
          user_id: userId,
          provider: "facebook",
          access_token: token,
          customer_id: adAccountId,
          connected: true,
        },
        {
          onConflict: "user_id,provider",
        },
      )
      .select()
      .single();

    if (error) {
      console.error("UPSERT ERROR:", error);

      return NextResponse.json(
        {
          error: "DB update failed",
          details: error.message,
          code: error.code,
        },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      adAccountId,
      integration: data,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unknown Facebook setup error";

    console.error("FB SETUP ERROR:", message);

    return NextResponse.json(
      {
        error: "Server error",
        details: message,
      },
      { status: 500 },
    );
  }
}
