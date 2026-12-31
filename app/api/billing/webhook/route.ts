import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

function verifyStripeSignature(
  payload: string,
  header: string | null,
  secret: string,
): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(",").map((kv) => {
      const [k, v] = kv.split("=");
      return [k, v];
    }),
  );

  const timestamp = parts.t;
  const signature = parts.v1;
  if (!timestamp || !signature) return false;

  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${payload}`, "utf8")
    .digest("hex");

  try {
    return crypto.timingSafeEqual(
      Buffer.from(signature, "hex"),
      Buffer.from(expected, "hex"),
    );
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const rawBody = await req.text();

  if (secret) {
    const valid = verifyStripeSignature(
      rawBody,
      req.headers.get("stripe-signature"),
      secret,
    );
    if (!valid) {
      return NextResponse.json(
        { error: "Invalid Stripe signature" },
        { status: 400 },
      );
    }
  }

  let event: {
    type?: string;
    data?: {
      object?: {
        client_reference_id?: string;
        customer?: string;
        status?: string;
        metadata?: { plan?: string };
      };
    };
  };

  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const obj = event.data?.object;

  if (event.type === "checkout.session.completed" && obj?.client_reference_id) {
    const plan = obj.metadata?.plan === "agency" ? "agency" : "pro";
    await supabaseAdmin.from("subscriptions").upsert(
      {
        user_id: obj.client_reference_id,
        plan,
        status: "active",
        stripe_customer_id: obj.customer ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
  } else if (
    event.type === "customer.subscription.deleted" &&
    obj?.customer
  ) {
    await supabaseAdmin
      .from("subscriptions")
      .update({
        plan: "starter",
        status: "cancelled",
        updated_at: new Date().toISOString(),
      })
      .eq("stripe_customer_id", obj.customer);
  }

  return NextResponse.json({ received: true });
}
