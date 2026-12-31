import { supabaseAdmin } from "@/lib/supabase-admin";
import { Campaign, MetricTotals, TimeSeriesPoint } from "@/types/campaign";
import SharedReportView from "./SharedReportView";

type SnapshotPayload = {
  campaigns?: Campaign[];
  totals?: MetricTotals;
  timeSeries?: TimeSeriesPoint[];
};

export const dynamic = "force-dynamic";

export default async function SharedReportPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const { data: report } = await supabaseAdmin
    .from("shared_reports")
    .select(
      "user_id, title, agency_name, platform, date_range, currency, is_active",
    )
    .eq("token", token)
    .eq("is_active", true)
    .single();

  if (!report) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--background)] text-[var(--foreground)] px-6">
        <div className="max-w-md text-center space-y-3 p-8 rounded-2xl border border-[var(--border)]">
          <h1 className="text-xl font-bold">Report Link Not Found</h1>
          <p className="text-sm text-gray-400">
            This shared report link is invalid or has been revoked by the
            agency.
          </p>
        </div>
      </div>
    );
  }

  const providers: Array<"facebook" | "google"> =
    report.platform === "facebook"
      ? ["facebook"]
      : report.platform === "google"
        ? ["google"]
        : ["facebook", "google"];

  const { data: snapshots } = await supabaseAdmin
    .from("campaign_snapshots")
    .select("provider, payload, synced_at")
    .eq("user_id", report.user_id)
    .eq("date_range", report.date_range)
    .in("provider", providers);

  const campaigns: Campaign[] = [];
  const totals: MetricTotals = {
    spend: 0,
    clicks: 0,
    impressions: 0,
    conversions: 0,
    conversionValue: 0,
  };
  const dateMap = new Map<string, TimeSeriesPoint>();
  const fbSeries: TimeSeriesPoint[] = [];
  const googleSeries: TimeSeriesPoint[] = [];
  let latestSyncedAt: string | null = null;

  for (const snap of snapshots ?? []) {
    const payload = (snap.payload ?? {}) as SnapshotPayload;
    if (snap.synced_at && (!latestSyncedAt || snap.synced_at > latestSyncedAt)) {
      latestSyncedAt = snap.synced_at;
    }

    if (payload.campaigns) {
      campaigns.push(...payload.campaigns);
    }
    if (payload.totals) {
      totals.spend += payload.totals.spend || 0;
      totals.clicks += payload.totals.clicks || 0;
      totals.impressions += payload.totals.impressions || 0;
      totals.conversions += payload.totals.conversions || 0;
      totals.conversionValue += payload.totals.conversionValue || 0;
    }
    if (payload.timeSeries) {
      if (snap.provider === "facebook") fbSeries.push(...payload.timeSeries);
      if (snap.provider === "google") googleSeries.push(...payload.timeSeries);
      for (const pt of payload.timeSeries) {
        const existing = dateMap.get(pt.date);
        if (existing) {
          existing.spend += pt.spend || 0;
          existing.clicks += pt.clicks || 0;
          existing.impressions += pt.impressions || 0;
          existing.conversions += pt.conversions || 0;
          existing.conversionValue += pt.conversionValue || 0;
        } else {
          dateMap.set(pt.date, { ...pt });
        }
      }
    }
  }

  campaigns.sort((a, b) => b.spend - a.spend);
  const timeSeries = Array.from(dateMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date),
  );

  return (
    <SharedReportView
      title={report.title}
      agencyName={report.agency_name}
      platform={report.platform}
      dateRange={report.date_range}
      currency={report.currency}
      syncedAt={latestSyncedAt}
      campaigns={campaigns}
      totals={totals}
      timeSeries={timeSeries}
      compareSeries={{ facebook: fbSeries, google: googleSeries }}
    />
  );
}
