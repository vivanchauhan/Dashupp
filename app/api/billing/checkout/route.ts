import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";

const PLAN_PRICES: Record<string, string | undefined> = {
  pro: process.env.STRIPE_PRICE_PRO_ID,
  agency: process.env.STRIPE_PRICE_AGENCY_ID,
};

export async function POST(req: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { plan } = await req.json().catch(() => ({}));
  const stripeKey = process.env.STRIPE_SECRET_KEY;
  const priceId = typeof plan === "string" ? PLAN_PRICES[plan] : undefined;

  if (!stripeKey || !priceId) {
    return NextResponse.json(
      {
        configured: false,
        message:
          "Stripe is not configured yet. Add STRIPE_SECRET_KEY, STRIPE_PRICE_PRO_ID, and STRIPE_PRICE_AGENCY_ID to .env.local to enable live checkout.",
      },
      { status: 501 },
    );
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;

  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${stripeKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      mode: "subscription",
      "line_items[0][price]": priceId,
      "line_items[0][quantity]": "1",
      success_url: `${appUrl}/dashboard/billing?checkout=success`,
      cancel_url: `${appUrl}/dashboard/billing?checkout=cancelled`,
      client_reference_id: userId,
      "metadata[plan]": plan,
    }),
  });

  const session = await res.json();
  if (!res.ok || !session.url) {
    return NextResponse.json(
      {
        configured: true,
        error: session.error?.message || "Failed to create Stripe session",
      },
      { status: 502 },
    );
  }

  return NextResponse.json({ configured: true, url: session.url });
}
