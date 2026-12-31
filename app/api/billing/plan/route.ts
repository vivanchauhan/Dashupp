import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { PlanTier } from "@/lib/plans";

export async function GET() {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { data } = await supabaseAdmin
      .from("subscriptions")
      .select("plan, status")
      .eq("user_id", userId)
      .single();

    const plan: PlanTier =
      data?.status === "active" &&
      (data.plan === "pro" || data.plan === "agency")
        ? data.plan
        : "starter";

    return NextResponse.json({
      plan,
      status: data?.status ?? "active",
    });
  } catch {
    return NextResponse.json({ plan: "starter", status: "active" });
  }
}
