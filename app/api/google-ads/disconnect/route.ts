import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function POST() {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { error } = await supabaseAdmin
      .from("integrations")
      .update({
        connected: false,
        access_token: null,
        refresh_token: null,
        expires_at: null,
        customer_id: null,
      })
      .eq("user_id", userId)
      .eq("provider", "google");

    if (error) {
      return NextResponse.json(
        { error: "Failed to disconnect Google Ads", details: error.message },
        { status: 500 },
      );
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unknown disconnect error";
    return NextResponse.json(
      { error: "Server error", details: message },
      { status: 500 },
    );
  }
}
