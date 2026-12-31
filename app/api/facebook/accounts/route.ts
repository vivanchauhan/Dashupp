import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";
import {
  listFacebookAdAccounts,
  saveFacebookAdAccount,
} from "@/lib/facebook-ads";

export async function GET() {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await listFacebookAdAccounts(userId);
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
    accounts: result.accounts,
    selectedAccountId: result.selectedAccountId,
  });
}

export async function POST(req: Request) {
  const userId = await getAuthenticatedUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const adAccountId =
    typeof body?.adAccountId === "string" ? body.adAccountId : "";

  const result = await saveFacebookAdAccount(userId, adAccountId);
  if (!result.success) {
    return NextResponse.json(
      { error: result.error, details: result.details },
      { status: result.status },
    );
  }

  return NextResponse.json({ success: true, adAccountId: result.adAccountId });
}
