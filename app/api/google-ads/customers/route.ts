import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";
import {
  fetchAndStoreGoogleCustomer,
  listAccessibleGoogleCustomers,
  saveGoogleCustomerId,
} from "@/lib/google-ads";

export async function GET() {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await listAccessibleGoogleCustomers(userId);
  if (!result.success) {
    return NextResponse.json(
      {
        error: result.error,
        reconnectRequired: result.reconnectRequired,
        details: result.details,
      },
      { status: result.status },
    );
  }

  return NextResponse.json({
    customerIds: result.customerIds,
    selectedCustomerId: result.selectedCustomerId,
  });
}

export async function POST(req: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const requestedCustomerId =
    typeof body?.customerId === "string" ? body.customerId : null;

  const result = requestedCustomerId
    ? await saveGoogleCustomerId(userId, requestedCustomerId)
    : await fetchAndStoreGoogleCustomer(userId);

  if (!result.success) {
    return NextResponse.json(
      {
        error: result.error,
        reconnectRequired: result.reconnectRequired,
        details: result.details,
      },
      { status: result.status },
    );
  }

  return NextResponse.json({
    success: true,
    customerId: result.customerId,
  });
}
