import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";
import {
  exchangeForLongLivedFacebookToken,
  storeFacebookIntegration,
} from "@/lib/facebook-ads";

export async function GET(req: Request) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
  const integrationsUrl = new URL("/dashboard/integrations", appUrl);

  try {
    const { searchParams } = new URL(req.url);
    const oauthError =
      searchParams.get("error_description") || searchParams.get("error");
    if (oauthError) {
      integrationsUrl.searchParams.set("error", oauthError);
      return NextResponse.redirect(integrationsUrl);
    }

    const code = searchParams.get("code");
    const stateUserId = searchParams.get("state");

    if (!code || !stateUserId) {
      integrationsUrl.searchParams.set(
        "error",
        "Missing Facebook OAuth code or state.",
      );
      return NextResponse.redirect(integrationsUrl);
    }

    const sessionUserId = await getAuthenticatedUserId();
    if (!sessionUserId || sessionUserId !== stateUserId) {
      const loginUrl = new URL("/login", appUrl);
      loginUrl.searchParams.set(
        "error",
        "Session mismatch during Facebook Ads connection. Please log in and try again.",
      );
      return NextResponse.redirect(loginUrl);
    }

    const appId =
      process.env.FACEBOOK_APP_ID || process.env.NEXT_PUBLIC_FACEBOOK_APP_ID;
    const appSecret = process.env.FACEBOOK_APP_SECRET;
    const redirectUri =
      process.env.FACEBOOK_REDIRECT_URI || `${appUrl}/api/facebook/callback`;

    if (!appId || !appSecret) {
      integrationsUrl.searchParams.set(
        "error",
        "FACEBOOK_APP_ID and FACEBOOK_APP_SECRET must be set in environment variables.",
      );
      return NextResponse.redirect(integrationsUrl);
    }

    const tokenUrl = new URL(
      "https://graph.facebook.com/v18.0/oauth/access_token",
    );
    tokenUrl.searchParams.set("client_id", appId);
    tokenUrl.searchParams.set("client_secret", appSecret);
    tokenUrl.searchParams.set("redirect_uri", redirectUri);
    tokenUrl.searchParams.set("code", code);

    const tokenRes = await fetch(tokenUrl, { cache: "no-store" });
    const tokenData = await tokenRes.json();

    if (!tokenRes.ok || !tokenData.access_token) {
      integrationsUrl.searchParams.set(
        "error",
        tokenData.error?.message || "Failed to exchange Facebook OAuth code.",
      );
      return NextResponse.redirect(integrationsUrl);
    }

    const { accessToken, expiresAt } = await exchangeForLongLivedFacebookToken(
      String(tokenData.access_token),
    );

    const saveResult = await storeFacebookIntegration(
      sessionUserId,
      accessToken,
      expiresAt,
    );

    if (!saveResult.success) {
      integrationsUrl.searchParams.set("error", saveResult.error);
      return NextResponse.redirect(integrationsUrl);
    }

    return NextResponse.redirect(integrationsUrl);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Facebook Ads connection failed.";
    integrationsUrl.searchParams.set("error", message);
    return NextResponse.redirect(integrationsUrl);
  }
}
