import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET() {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabaseAdmin
    .from("shared_reports")
    .select(
      "id, token, title, agency_name, platform, date_range, currency, is_active, created_at",
    )
    .eq("user_id", userId)
    .eq("is_active", true)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json(
      {
        error:
          "Shared reports table not found yet. Run 005_shared_reports.sql in Supabase.",
        details: error.message,
      },
      { status: 500 },
    );
  }

  return NextResponse.json({ reports: data ?? [] });
}

export async function POST(req: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const title =
    typeof body?.title === "string" && body.title.trim()
      ? body.title.trim()
      : "Campaign Performance Report";
  const agencyName =
    typeof body?.agencyName === "string" && body.agencyName.trim()
      ? body.agencyName.trim()
      : null;
  const platform =
    body?.platform === "facebook" ||
    body?.platform === "google" ||
    body?.platform === "all"
      ? body.platform
      : "all";
  const dateRange =
    body?.dateRange === "7d" ||
    body?.dateRange === "30d" ||
    body?.dateRange === "90d" ||
    body?.dateRange === "max"
      ? body.dateRange
      : "30d";
  const currency =
    typeof body?.currency === "string" && body.currency.trim()
      ? body.currency.trim().toUpperCase()
      : "INR";

  const token = crypto.randomBytes(18).toString("base64url");

  const { data, error } = await supabaseAdmin
    .from("shared_reports")
    .insert({
      token,
      user_id: userId,
      title,
      agency_name: agencyName,
      platform,
      date_range: dateRange,
      currency,
      is_active: true,
    })
    .select(
      "id, token, title, agency_name, platform, date_range, currency, is_active, created_at",
    )
    .single();

  if (error || !data) {
    return NextResponse.json(
      {
        error:
          "Failed to create share link. Make sure 005_shared_reports.sql has been run in Supabase.",
        details: error?.message,
      },
      { status: 500 },
    );
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;

  return NextResponse.json({
    report: data,
    url: `${appUrl}/share/${data.token}`,
  });
}

export async function DELETE(req: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const id = typeof body?.id === "string" ? body.id : "";
  if (!id) {
    return NextResponse.json({ error: "Missing report id" }, { status: 400 });
  }

  const { error } = await supabaseAdmin
    .from("shared_reports")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);

  if (error) {
    return NextResponse.json(
      { error: "Failed to revoke share link", details: error.message },
      { status: 500 },
    );
  }

  return NextResponse.json({ success: true });
}
