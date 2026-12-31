import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function POST() {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data, error } = await supabaseAdmin
      .from("integrations")
      .update({
        connected: false,
        access_token: null,
        customer_id: null,
        refresh_token: null,
        expires_at: null,
      })
      .eq("user_id", userId)
      .eq("provider", "facebook")
      .select()
      .single();

    if (error) {
      console.error("FACEBOOK DISCONNECT ERROR:", error);

      return NextResponse.json(
        {
          error: "Failed to disconnect Facebook",
          details: error.message,
        },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      integration: data,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unknown disconnect error";

    console.error("FACEBOOK DISCONNECT ERROR:", message);

    return NextResponse.json(
      {
        error: "Server error",
        details: message,
      },
      { status: 500 },
    );
  }
}
