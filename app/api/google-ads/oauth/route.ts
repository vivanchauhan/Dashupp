import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";

export async function GET(req: Request) {
  const userId = await getAuthenticatedUserId();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;

  if (!userId) {
    return NextResponse.redirect(new URL("/login", appUrl));
  }

  const clientId =
    process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI ||
    process.env.NEXT_PUBLIC_GOOGLE_REDIRECT_URI ||
    `${appUrl}/api/google-account`;

  if (!clientId) {
    const target = new URL("/dashboard/integrations", appUrl);
    target.searchParams.set(
      "error",
      "GOOGLE_CLIENT_ID is not set in your server environment variables.",
    );
    return NextResponse.redirect(target);
  }

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "https://www.googleapis.com/auth/adwords");
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("prompt", "consent select_account");
  authUrl.searchParams.set("state", userId);

  return NextResponse.redirect(authUrl);
}
