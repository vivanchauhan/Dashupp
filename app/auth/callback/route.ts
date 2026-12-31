import { NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/auth";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") || "/dashboard";
  const oauthError =
    searchParams.get("error_description") || searchParams.get("error");

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
  const safeNext = next.startsWith("/") ? next : "/dashboard";

  if (oauthError) {
    const errorTarget = new URL(safeNext, appUrl);
    errorTarget.searchParams.set("error", oauthError);
    return NextResponse.redirect(errorTarget);
  }

  if (code) {
    const supabase = await createServerSupabase();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (error) {
      const loginUrl = new URL("/login", appUrl);
      loginUrl.searchParams.set("error", error.message);
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.redirect(new URL(safeNext, appUrl));
}
