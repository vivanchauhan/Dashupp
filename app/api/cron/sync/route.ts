import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { normalizeFacebookToken } from "@/lib/facebook-ads";
import { getValidGoogleIntegration } from "@/lib/google-ads";
import { setCachedAdsPayload } from "@/lib/metrics-cache";
import { evaluateDashboardAlerts } from "@/lib/alerts";
import { deliverAlerts } from "@/lib/alert-delivery";
import { Campaign, MetricTotals, TimeSeriesPoint } from "@/types/campaign";

function getChange(curr: number, prev: number) {
  if (prev === 0) return curr === 0 ? 0 : 100;
  return ((curr - prev) / prev) * 100;
}

async function syncFacebookForUser(userId: string, rawToken: unknown, adAccountId: string) {
  const token = normalizeFacebookToken(rawToken);
  if (!token || !adAccountId) return null;

  const accountId = adAccountId.startsWith("act_")
    ? adAccountId
    : `act_${adAccountId}`;

  const until = new Date();
  const since = new Date();
  since.setDate(until.getDate() - 6);
  const timeRange = {
    since: since.toISOString().split("T")[0],
    until: until.toISOString().split("T")[0],
  };

  const url = new URL(`https://graph.facebook.com/v18.0/${accountId}/campaigns`);
  url.searchParams.set(
    "fields",
    `id,name,status,insights.time_range(${JSON.stringify(timeRange)}){spend,clicks,impressions}`,
  );
  url.searchParams.set("limit", "500");

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const json = await res.json();
  if (!res.ok || json.error) return null;

  const campaigns: Campaign[] = (json.data ?? []).map(
    (c: {
      id: string;
      name: string;
      status: string;
      insights?: { data?: Array<{ spend?: string; clicks?: string; impressions?: string }> };
    }) => {
      const ins = c.insights?.data?.[0];
      return {
        id: c.id,
        name: c.name,
        status: c.status,
        platform: "facebook" as const,
        spend: Number(ins?.spend || 0),
        clicks: Number(ins?.clicks || 0),
        impressions: Number(ins?.impressions || 0),
        conversions: 0,
        conversionValue: 0,
      };
    },
  );

  const totals: MetricTotals = campaigns.reduce(
    (acc, c) => {
      acc.spend += c.spend;
      acc.clicks += c.clicks;
      acc.impressions += c.impressions;
      return acc;
    },
    { spend: 0, clicks: 0, impressions: 0, conversions: 0, conversionValue: 0 },
  );

  await setCachedAdsPayload(userId, "facebook", "7d", {
    campaigns,
    totals,
    prevTotals: { spend: 0, clicks: 0, impressions: 0, conversions: 0, conversionValue: 0 },
    changes: { spend: getChange(totals.spend, 0) },
    timeSeries: [] as TimeSeriesPoint[],
  });

  return { campaigns, totals };
}

export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = req.headers.get("authorization");
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const { data: integrations, error } = await supabaseAdmin
    .from("integrations")
    .select("user_id, provider, access_token, customer_id")
    .eq("connected", true);

  if (error || !integrations) {
    return NextResponse.json(
      { error: "Failed to load integrations" },
      { status: 500 },
    );
  }

  let synced = 0;
  let alertsSent = 0;

  for (const row of integrations) {
    try {
      if (row.provider === "facebook" && row.customer_id) {
        const result = await syncFacebookForUser(
          row.user_id,
          row.access_token,
          row.customer_id,
        );
        if (result) {
          synced += 1;
          const alerts = evaluateDashboardAlerts(
            result.campaigns,
            result.totals,
            {},
          );
          if (alerts.length > 0) {
            const { data: rules } = await supabaseAdmin
              .from("alert_rules")
              .select("alert_email, slack_webhook_url")
              .eq("user_id", row.user_id)
              .single();

            const delivered = await deliverAlerts({
              email: rules?.alert_email,
              slackWebhookUrl: rules?.slack_webhook_url,
              alerts,
            });
            if (delivered.emailSent || delivered.slackSent) alertsSent += 1;
          }
        }
      } else if (row.provider === "google") {
        // Proactively refresh expiring Google OAuth tokens
        const refreshed = await getValidGoogleIntegration(row.user_id);
        if (refreshed.success) synced += 1;
      }
    } catch {
      // Continue syncing remaining accounts even if one fails
    }
  }

  return NextResponse.json({
    success: true,
    checked: integrations.length,
    synced,
    alertsSent,
  });
}
