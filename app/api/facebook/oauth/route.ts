import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";

export async function GET(req: Request) {
  const userId = await getAuthenticatedUserId();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;

  if (!userId) {
    return NextResponse.redirect(new URL("/login", appUrl));
  }

  const appId =
    process.env.FACEBOOK_APP_ID || process.env.NEXT_PUBLIC_FACEBOOK_APP_ID;
  const redirectUri =
    process.env.FACEBOOK_REDIRECT_URI || `${appUrl}/api/facebook/callback`;

  if (!appId) {
    const target = new URL("/dashboard/integrations", appUrl);
    target.searchParams.set(
      "error",
      "FACEBOOK_APP_ID is not set in your server environment variables. Add FACEBOOK_APP_ID, FACEBOOK_APP_SECRET, and FACEBOOK_REDIRECT_URI in Vercel and redeploy.",
    );
    return NextResponse.redirect(target);
  }

  const authUrl = new URL("https://www.facebook.com/v18.0/dialog/oauth");
  authUrl.searchParams.set("client_id", appId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("scope", "ads_read,ads_management");
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("state", userId);

  return NextResponse.redirect(authUrl);
}
