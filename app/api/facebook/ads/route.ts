import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { getCachedAdsPayload, setCachedAdsPayload } from "@/lib/metrics-cache";
import { normalizeFacebookToken } from "@/lib/facebook-ads";
import { MetricTotals, TimeSeriesPoint } from "@/types/campaign";

type FbAction = {
  action_type?: string;
  value?: string | number;
};

type FbInsightRow = {
  date_start?: string;
  spend?: string | number;
  clicks?: string | number;
  impressions?: string | number;
  actions?: FbAction[];
  action_values?: FbAction[];
};

type FbCampaignRow = {
  id: string;
  name: string;
  status: string;
  insights?: {
    data?: FbInsightRow[];
  };
};

const CONVERSION_ACTION_TYPES = new Set([
  "purchase",
  "offsite_conversion.fb_pixel_purchase",
  "lead",
  "offsite_conversion.fb_pixel_lead",
  "complete_registration",
  "offsite_conversion.fb_pixel_complete_registration",
  "onsite_conversion.lead_grouped",
]);

function extractConversions(actions?: FbAction[]): number {
  if (!actions) return 0;
  return actions.reduce((sum, a) => {
    if (a.action_type && CONVERSION_ACTION_TYPES.has(a.action_type)) {
      return sum + Number(a.value || 0);
    }
    return sum;
  }, 0);
}

function extractConversionValue(actionValues?: FbAction[]): number {
  if (!actionValues) return 0;
  return actionValues.reduce((sum, a) => {
    if (a.action_type && CONVERSION_ACTION_TYPES.has(a.action_type)) {
      return sum + Number(a.value || 0);
    }
    return sum;
  }, 0);
}

function getTotals(data: FbCampaignRow[]): MetricTotals {
  return data.reduce(
    (acc, c) => {
      const insight = c.insights?.data?.[0];
      acc.spend += Number(insight?.spend || 0);
      acc.clicks += Number(insight?.clicks || 0);
      acc.impressions += Number(insight?.impressions || 0);
      acc.conversions += extractConversions(insight?.actions);
      acc.conversionValue += extractConversionValue(insight?.action_values);
      return acc;
    },
    {
      spend: 0,
      clicks: 0,
      impressions: 0,
      conversions: 0,
      conversionValue: 0,
    },
  );
}

function getChange(curr: number, prev: number) {
  if (prev === 0) {
    return curr === 0 ? 0 : 100;
  }
  return ((curr - prev) / prev) * 100;
}

export async function POST(req: Request) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { dateRange, forceRefresh } = await req.json();
    const rangeKey =
      dateRange === "30d" || dateRange === "90d" || dateRange === "max"
        ? dateRange
        : "7d";
    const isMax = rangeKey === "max";
    const days = rangeKey === "90d" ? 90 : rangeKey === "30d" ? 30 : 7;

    if (!forceRefresh) {
      const cached = await getCachedAdsPayload<Record<string, unknown>>(
        userId,
        "facebook",
        rangeKey,
      );
      if (cached) {
        return NextResponse.json({
          ...cached.payload,
          cached: true,
          syncedAt: cached.syncedAt,
        });
      }
    }

    const until = new Date();
    const since = new Date();
    since.setDate(until.getDate() - (days - 1));

    const timeRange = {
      since: since.toISOString().split("T")[0],
      until: until.toISOString().split("T")[0],
    };

    const prevUntil = new Date(since);
    prevUntil.setDate(prevUntil.getDate() - 1);

    const prevSince = new Date(prevUntil);
    prevSince.setDate(prevSince.getDate() - (days - 1));

    const prevRange = {
      since: prevSince.toISOString().split("T")[0],
      until: prevUntil.toISOString().split("T")[0],
    };

    const { data, error } = await supabaseAdmin
      .from("integrations")
      .select("access_token, customer_id, connected")
      .eq("user_id", userId)
      .eq("provider", "facebook")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: "No FB integration found" },
        { status: 404 },
      );
    }

    if (!data.connected) {
      return NextResponse.json(
        { error: "Facebook integration is disconnected" },
        { status: 400 },
      );
    }

    const token = normalizeFacebookToken(data.access_token);
    const adAccountId = String(data.customer_id ?? "").trim();

    if (
      !token ||
      token === "undefined" ||
      token === "null" ||
      token === "[object Object]"
    ) {
      return NextResponse.json(
        {
          error: "Stored Facebook access token is malformed",
          reconnectRequired: true,
        },
        { status: 400 },
      );
    }

    if (!adAccountId) {
      return NextResponse.json(
        { error: "No ad account id found" },
        { status: 400 },
      );
    }

    const accountId = adAccountId.startsWith("act_")
      ? adAccountId
      : `act_${adAccountId}`;

    const fetchCampaigns = async (range: typeof timeRange | null) => {
      const url = new URL(
        `https://graph.facebook.com/v18.0/${accountId}/campaigns`,
      );
      const insightSelector = range
        ? `insights.time_range(${JSON.stringify(range)})`
        : "insights.date_preset(maximum)";
      url.searchParams.set(
        "fields",
        `id,name,status,${insightSelector}{spend,clicks,impressions,actions,action_values}`,
      );
      url.searchParams.set("limit", "500");

      const response = await fetch(url, {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      });

      const result = await response.json();
      if (!response.ok || result.error) {
        throw new Error(
          result.error?.message ||
            `Facebook API returned status ${response.status}`,
        );
      }

      return (result.data ?? []) as FbCampaignRow[];
    };

    const fetchDailyInsights = async (
      range: typeof timeRange | null,
    ): Promise<TimeSeriesPoint[]> => {
      const url = new URL(
        `https://graph.facebook.com/v18.0/${accountId}/insights`,
      );
      if (range) {
        url.searchParams.set("time_range", JSON.stringify(range));
      } else {
        url.searchParams.set("date_preset", "maximum");
      }
      url.searchParams.set("time_increment", "1");
      url.searchParams.set(
        "fields",
        "date_start,spend,clicks,impressions,actions,action_values",
      );
      url.searchParams.set("limit", "500");

      const response = await fetch(url, {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      });

      const result = await response.json();
      if (!response.ok || result.error) {
        return [];
      }

      const rows = (result.data ?? []) as FbInsightRow[];
      return rows
        .map((r) => ({
          date: r.date_start ?? "",
          spend: Number(r.spend || 0),
          clicks: Number(r.clicks || 0),
          impressions: Number(r.impressions || 0),
          conversions: extractConversions(r.actions),
          conversionValue: extractConversionValue(r.action_values),
        }))
        .filter((r) => r.date !== "")
        .sort((a, b) => a.date.localeCompare(b.date));
    };

    const [currentRows, prevRows, timeSeries] = await Promise.all([
      fetchCampaigns(isMax ? null : timeRange),
      isMax ? Promise.resolve([] as FbCampaignRow[]) : fetchCampaigns(prevRange),
      fetchDailyInsights(isMax ? null : timeRange),
    ]);

    const currentTotals = getTotals(currentRows);
    const prevTotals = getTotals(prevRows);

    const changes = isMax
      ? {}
      : {
          spend: getChange(currentTotals.spend, prevTotals.spend),
          clicks: getChange(currentTotals.clicks, prevTotals.clicks),
          impressions: getChange(
            currentTotals.impressions,
            prevTotals.impressions,
          ),
          conversions: getChange(
            currentTotals.conversions,
            prevTotals.conversions,
          ),
        };

    const campaigns = currentRows.map((c) => {
      const insight = c.insights?.data?.[0];
      return {
        id: c.id,
        name: c.name,
        status: c.status,
        platform: "facebook" as const,
        spend: Number(insight?.spend || 0),
        clicks: Number(insight?.clicks || 0),
        impressions: Number(insight?.impressions || 0),
        conversions: extractConversions(insight?.actions),
        conversionValue: extractConversionValue(insight?.action_values),
      };
    });

    const payload = {
      campaigns,
      changes,
      totals: currentTotals,
      prevTotals,
      timeSeries,
    };

    await setCachedAdsPayload(userId, "facebook", rangeKey, payload);

    return NextResponse.json({
      ...payload,
      cached: false,
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unknown Facebook API error";

    return NextResponse.json(
      { error: "Facebook API failed", details: message },
      { status: 502 },
    );
  }
}
