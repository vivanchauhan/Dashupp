import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { encryptToken } from "@/lib/crypto";
import { fetchAndStoreGoogleCustomer } from "@/lib/google-ads";

type IntegrationUpdate = {
  user_id: string;
  provider: string;
  connected: boolean;
  access_token: string;
  expires_at: number;
  refresh_token?: string;
};

export async function GET(req: Request) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;

  try {
    const { searchParams } = new URL(req.url);
    const oauthError = searchParams.get("error");
    if (oauthError) {
      const target = new URL("/dashboard/integrations", appUrl);
      target.searchParams.set("error", `Google OAuth failed: ${oauthError}`);
      return NextResponse.redirect(target);
    }

    const code = searchParams.get("code");
    const stateUserId = searchParams.get("state");

    if (!code || !stateUserId) {
      const target = new URL("/dashboard/integrations", appUrl);
      target.searchParams.set("error", "Missing Google OAuth code or state.");
      return NextResponse.redirect(target);
    }

    const sessionUserId = await getAuthenticatedUserId();
    if (!sessionUserId || sessionUserId !== stateUserId) {
      const target = new URL("/login", appUrl);
      target.searchParams.set(
        "error",
        "Session mismatch during Google Ads connection. Please log in and try again.",
      );
      return NextResponse.redirect(target);
    }

    const redirectUri =
      process.env.GOOGLE_REDIRECT_URI ||
      process.env.NEXT_PUBLIC_GOOGLE_REDIRECT_URI ||
      `${appUrl}/api/google-account`;

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        code,
        client_id:
          process.env.GOOGLE_CLIENT_ID ||
          process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
          "",
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    const tokenData = await tokenRes.json();

    if (tokenData.error || !tokenData.access_token) {
      console.error("GOOGLE TOKEN ERROR:", tokenData);
      return NextResponse.json(
        { error: "No access token received" },
        { status: 400 },
      );
    }

    const updateData: IntegrationUpdate = {
      user_id: sessionUserId,
      provider: "google",
      connected: true,
      access_token: encryptToken(tokenData.access_token),
      expires_at: Date.now() + tokenData.expires_in * 1000,
    };

    if (tokenData.refresh_token) {
      updateData.refresh_token = encryptToken(tokenData.refresh_token);
    }

    const { error } = await supabaseAdmin
      .from("integrations")
      .upsert(updateData, {
        onConflict: "user_id,provider",
      });

    if (error) {
      console.error("DB ERROR:", error);
      return NextResponse.json(
        { error: "Failed to save integration" },
        { status: 500 },
      );
    }

    const customerResult = await fetchAndStoreGoogleCustomer(
      sessionUserId,
      String(tokenData.access_token),
    );
    if (!customerResult.success) {
      await supabaseAdmin
        .from("integrations")
        .update({ connected: false })
        .eq("user_id", sessionUserId)
        .eq("provider", "google");

      const target = new URL("/dashboard/integrations", appUrl);
      target.searchParams.set("error", customerResult.error);
      return NextResponse.redirect(target);
    }

    return NextResponse.redirect(new URL("/dashboard/integrations", appUrl));
  } catch (err) {
    console.error("GOOGLE AUTH ERROR:", err);
    const target = new URL("/dashboard/integrations", appUrl);
    target.searchParams.set("error", "Google Ads connection failed.");
    return NextResponse.redirect(target);
  }
}
