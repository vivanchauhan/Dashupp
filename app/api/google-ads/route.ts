import { NextResponse } from "next/server";
import { getAuthenticatedUserId } from "@/lib/auth";
import { getValidGoogleIntegration } from "@/lib/google-ads";
import { getCachedAdsPayload, setCachedAdsPayload } from "@/lib/metrics-cache";
import { Campaign, MetricTotals, TimeSeriesPoint } from "@/types/campaign";

type GoogleRow = {
  campaign?: {
    id?: string;
    name?: string;
    status?: string;
  };
  segments?: {
    date?: string;
  };
  metrics?: {
    clicks?: string | number;
    impressions?: string | number;
    costMicros?: string | number;
    cost_micros?: string | number;
    conversions?: string | number;
    conversionsValue?: string | number;
    conversions_value?: string | number;
  };
};

type DateRange = {
  since: string;
  until: string;
};

function buildDateRanges(dateRange?: string): {
  current: DateRange;
  previous: DateRange;
} {
  const days = dateRange === "90d" ? 90 : dateRange === "30d" ? 30 : 7;

  const until = new Date();
  const since = new Date();
  since.setDate(until.getDate() - (days - 1));

  const prevUntil = new Date(since);
  prevUntil.setDate(prevUntil.getDate() - 1);

  const prevSince = new Date(prevUntil);
  prevSince.setDate(prevSince.getDate() - (days - 1));

  return {
    current: {
      since: since.toISOString().split("T")[0],
      until: until.toISOString().split("T")[0],
    },
    previous: {
      since: prevSince.toISOString().split("T")[0],
      until: prevUntil.toISOString().split("T")[0],
    },
  };
}

function getTotals(rows: GoogleRow[]): MetricTotals {
  return rows.reduce(
    (acc, row) => {
      const micros = Number(
        row.metrics?.costMicros ?? row.metrics?.cost_micros ?? 0,
      );
      acc.spend += micros / 1_000_000;
      acc.clicks += Number(row.metrics?.clicks ?? 0);
      acc.impressions += Number(row.metrics?.impressions ?? 0);
      acc.conversions += Number(row.metrics?.conversions ?? 0);
      acc.conversionValue += Number(
        row.metrics?.conversionsValue ?? row.metrics?.conversions_value ?? 0,
      );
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

    const body = await req.json().catch(() => ({}));
    const rangeKey =
      body?.dateRange === "30d" ||
      body?.dateRange === "90d" ||
      body?.dateRange === "max"
        ? body.dateRange
        : "7d";
    const isMax = rangeKey === "max";
    const forceRefresh = Boolean(body?.forceRefresh);

    if (!forceRefresh) {
      const cached = await getCachedAdsPayload<Record<string, unknown>>(
        userId,
        "google",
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

    const { current: timeRange, previous: prevRange } = buildDateRanges(
      rangeKey,
    );

    const integration = await getValidGoogleIntegration(userId);
    if (!integration.success) {
      return NextResponse.json(
        {
          error: integration.error,
          reconnectRequired: integration.reconnectRequired,
          details: integration.details,
        },
        { status: integration.status },
      );
    }

    if (!integration.customerId) {
      return NextResponse.json(
        { error: "No Google Ads customer_id selected" },
        { status: 400 },
      );
    }

    const devToken = (process.env.GOOGLE_ADS_DEVELOPER_TOKEN ?? "").trim();
    const customerId = integration.customerId.trim();
    const apiVersion = process.env.GOOGLE_ADS_API_VERSION || "v26";
    const fetchRows = async (range: DateRange | null): Promise<GoogleRow[]> => {
      const today = new Date().toISOString().split("T")[0];
      const whereClause = range
        ? `WHERE segments.date BETWEEN '${range.since}' AND '${range.until}'`
        : `WHERE segments.date BETWEEN '2015-01-01' AND '${today}'`;
      const res = await fetch(
        `https://googleads.googleapis.com/${apiVersion}/customers/${customerId}/googleAds:search`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${integration.accessToken.trim()}`,
            "developer-token": devToken,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            query: `
              SELECT
                campaign.id,
                campaign.name,
                campaign.status,
                segments.date,
                metrics.clicks,
                metrics.impressions,
                metrics.cost_micros,
                metrics.conversions,
                metrics.conversions_value
              FROM campaign
              ${whereClause}
            `,
          }),
          cache: "no-store",
        },
      );

      const text = await res.text();
      let json: {
        results?: GoogleRow[];
        error?: {
          message?: string;
          details?: Array<{
            errors?: Array<{
              message?: string;
              errorCode?: Record<string, string>;
            }>;
          }>;
        };
      };
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error(
          `Google Ads API (${apiVersion}) returned status ${res.status} (non-JSON)`,
        );
      }

      if (!res.ok || json.error) {
        console.error(
          "GOOGLE ADS search ERROR:",
          JSON.stringify({ status: res.status, customerId, error: json.error }, null, 2),
        );
        const inner = json.error?.details?.[0]?.errors?.[0];
        const innerMsg = inner
          ? `${Object.values(inner.errorCode ?? {}).join(", ")}: ${inner.message ?? ""}`
          : "";
        throw new Error(
          innerMsg ||
            json.error?.message ||
            `Google Ads API returned status ${res.status}`,
        );
      }

      return json.results ?? [];
    };

    const [currentRows, prevRows] = await Promise.all([
      fetchRows(isMax ? null : timeRange),
      isMax ? Promise.resolve([] as GoogleRow[]) : fetchRows(prevRange),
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

    // Aggregate segmented rows by campaign ID
    const campaignMap = new Map<string, Campaign>();
    const dateMap = new Map<string, TimeSeriesPoint>();

    for (const row of currentRows) {
      const id = String(row.campaign?.id ?? "");
      const spend =
        Number(row.metrics?.costMicros ?? row.metrics?.cost_micros ?? 0) /
        1_000_000;
      const clicks = Number(row.metrics?.clicks ?? 0);
      const impressions = Number(row.metrics?.impressions ?? 0);
      const conversions = Number(row.metrics?.conversions ?? 0);
      const conversionValue = Number(
        row.metrics?.conversionsValue ?? row.metrics?.conversions_value ?? 0,
      );

      const existingCampaign = campaignMap.get(id);
      if (existingCampaign) {
        existingCampaign.spend += spend;
        existingCampaign.clicks += clicks;
        existingCampaign.impressions += impressions;
        existingCampaign.conversions += conversions;
        existingCampaign.conversionValue += conversionValue;
      } else {
        campaignMap.set(id, {
          id,
          name: row.campaign?.name ?? "Unnamed Campaign",
          status: row.campaign?.status ?? "UNKNOWN",
          platform: "google",
          spend,
          clicks,
          impressions,
          conversions,
          conversionValue,
        });
      }

      const date = row.segments?.date;
      if (date) {
        const existingDate = dateMap.get(date);
        if (existingDate) {
          existingDate.spend += spend;
          existingDate.clicks += clicks;
          existingDate.impressions += impressions;
          existingDate.conversions += conversions;
          existingDate.conversionValue += conversionValue;
        } else {
          dateMap.set(date, {
            date,
            spend,
            clicks,
            impressions,
            conversions,
            conversionValue,
          });
        }
      }
    }

    const campaigns = Array.from(campaignMap.values());
    const timeSeries = Array.from(dateMap.values()).sort((a, b) =>
      a.date.localeCompare(b.date),
    );

    const payload = {
      campaigns,
      changes,
      totals: currentTotals,
      prevTotals,
      timeSeries,
    };

    await setCachedAdsPayload(userId, "google", rangeKey, payload);

    return NextResponse.json({
      ...payload,
      cached: false,
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unknown Google Ads API error";
    return NextResponse.json(
      { error: "Google Ads API failed", details: message },
      { status: 502 },
    );
  }
}
